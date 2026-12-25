// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {
    IERC20,
    SafeERC20
} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {AMMFactory, AMMPair} from "./AMMFactory.sol";
import {AMMLibrary} from "../libraries/AMMLibrary.sol";
/// @notice 用户入口。只从调用者扣款，所有输出直接交给调用者，路由不托管余额。
contract AMMRouter is ReentrancyGuard {
    using SafeERC20 for IERC20;
    AMMFactory public immutable factory;
    error Expired();
    error Slippage();
    error MissingPair();
    constructor(AMMFactory registry) {
        if (address(registry).code.length == 0) revert MissingPair();
        factory = registry;
    }
    modifier timely(uint256 deadline) {
        if (block.timestamp > deadline) revert Expired();
        _;
    }
    function _pair(address a, address b) private view returns (AMMPair pair) {
        pair = AMMPair(factory.getPair(a, b));
        if (address(pair) == address(0)) revert MissingPair();
    }
    /// @notice 按调用者指定的代币顺序返回储备，避免前端自行排序。
    function getReserves(
        address a,
        address b
    ) public view returns (uint256, uint256) {
        (uint112 x, uint112 y) = _pair(a, b).getReserves();
        return a < b ? (x, y) : (y, x);
    }
    /// @notice 单跳精确输入报价，已包含手续费和价格影响。
    function getAmountOut(
        address a,
        address b,
        uint256 input
    ) external view returns (uint256) {
        (uint256 x, uint256 y) = getReserves(a, b);
        return AMMLibrary.amountOut(input, x, y);
    }
    /// @notice 输入两侧预算上限，返回实际需要授权的金额。必须先创建交易对。
    function quoteLiquidity(
        address a,
        address b,
        uint256 maxA,
        uint256 maxB
    ) public view returns (uint256, uint256) {
        (uint256 x, uint256 y) = getReserves(a, b);
        return AMMLibrary.amounts(maxA, maxB, x, y);
    }
    /// @notice 按当前储备估算可获得的 LP 最小单位，首笔扣除永久锁定份额。实际成交以 Mint 事件为准。
    function previewLiquidity(
        address a,
        address b,
        uint256 maxA,
        uint256 maxB
    ) external view returns (uint256 shares) {
        (uint256 amountA, uint256 amountB) = quoteLiquidity(a, b, maxA, maxB);
        AMMPair pair = _pair(a, b);
        uint256 supply = pair.totalSupply();
        if (supply == 0) {
            uint256 root = Math.sqrt(amountA * amountB);
            return
                root > pair.MINIMUM_LIQUIDITY()
                    ? root - pair.MINIMUM_LIQUIDITY()
                    : 0;
        }
        (uint256 x, uint256 y) = getReserves(a, b);
        return Math.min((amountA * supply) / x, (amountB * supply) / y);
    }

    /// @dev 精确授权本次交易量，池在同一交易中拉取。失败时所有扣款和授权一起回滚。
    function _prepare(address asset, address pair, uint256 amount) private {
        IERC20 token = IERC20(asset);
        uint256 beforeBalance = token.balanceOf(address(this));
        token.safeTransferFrom(msg.sender, address(this), amount);
        if (token.balanceOf(address(this)) != beforeBalance + amount)
            revert Slippage();
        token.forceApprove(pair, amount);
    }
    /// @notice 按比例投入两种代币；任一实际投入低于下限时整笔回滚。
    /// @param deadline 最晚执行时间，Unix 秒，等于当前时间仍有效。
    function addLiquidity(
        address a,
        address b,
        uint256 maxA,
        uint256 maxB,
        uint256 minA,
        uint256 minB,
        uint256 deadline
    )
        external
        timely(deadline)
        nonReentrant
        returns (uint256 amountA, uint256 amountB, uint256 shares)
    {
        AMMPair pair = _pair(a, b);
        (amountA, amountB) = quoteLiquidity(a, b, maxA, maxB);
        if (amountA < minA || amountB < minB || amountA == 0 || amountB == 0)
            revert Slippage();
        _prepare(a, address(pair), amountA);
        _prepare(b, address(pair), amountB);
        shares =
            a < b
                ? pair.mint(msg.sender, amountA, amountB)
                : pair.mint(msg.sender, amountB, amountA);
    }
    /// @notice 先授权路由使用 LP。返回顺序与 a、b 一致，双边最低到账量均受保护。
    function removeLiquidity(
        address a,
        address b,
        uint256 shares,
        uint256 minA,
        uint256 minB,
        uint256 deadline
    )
        external
        timely(deadline)
        nonReentrant
        returns (uint256 amountA, uint256 amountB)
    {
        AMMPair pair = _pair(a, b);
        if (shares == 0) revert AMMLibrary.InvalidAmount();
        IERC20(address(pair)).safeTransferFrom(
            msg.sender,
            address(this),
            shares
        );
        (uint256 x, uint256 y) = pair.burn(msg.sender, shares);
        (amountA, amountB) = a < b ? (x, y) : (y, x);
        if (amountA < minA || amountB < minB) revert Slippage();
    }
    /// @notice 用确定数量的 a 兑换 b。实际输出小于 minOut 或交易过期时回滚授权扣款。
    function swapExactTokensForTokens(
        address a,
        address b,
        uint256 input,
        uint256 minOut,
        uint256 deadline
    ) external timely(deadline) nonReentrant returns (uint256 output) {
        if (input == 0) revert AMMLibrary.InvalidAmount();
        AMMPair pair = _pair(a, b);
        _prepare(a, address(pair), input);
        output = pair.swap(a, msg.sender, input);
        if (output < minOut) revert Slippage();
    }
}
