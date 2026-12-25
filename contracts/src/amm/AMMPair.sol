// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC20, IERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {AMMLibrary} from "../libraries/AMMLibrary.sol";

/// @title 双资产恒定乘积交易池，池地址同时是可转让的 ERC20 LP 凭证地址。
/// @dev 仅支持标准、余额稳定的 ERC20。每笔操作只从调用方扣款，额外转账不算作其输入。
contract AMMPair is ERC20, ReentrancyGuard {
    using SafeERC20 for IERC20;
    address public immutable factory;
    address public immutable token0;
    address public immutable token1;
    uint256 public constant MINIMUM_LIQUIDITY = 1000;
    uint112 private reserve0;
    uint112 private reserve1;
    error InvalidRecipient();
    error ReserveOverflow();
    error InvalidInput();
    event Sync(uint112 reserve0, uint112 reserve1);
    event Mint(
        address indexed recipient,
        uint256 amount0,
        uint256 amount1,
        uint256 liquidity
    );
    event Burn(
        address indexed recipient,
        uint256 amount0,
        uint256 amount1,
        uint256 liquidity
    );
    event Swap(
        address indexed recipient,
        address indexed tokenIn,
        uint256 amountIn,
        uint256 amountOut
    );
    constructor(
        address first,
        address second
    ) ERC20("Bounty Liquidity", "BLP") {
        factory = msg.sender;
        token0 = first;
        token1 = second;
    }
    /// @notice 按地址升序返回上次结算后的储备，直接捐赠在下次结算时计入。
    function getReserves() external view returns (uint112, uint112) {
        return (reserve0, reserve1);
    }
    function _balances() private view returns (uint256, uint256) {
        return (
            IERC20(token0).balanceOf(address(this)),
            IERC20(token1).balanceOf(address(this))
        );
    }
    function _sync() private {
        (uint256 x, uint256 y) = _balances();
        if (x > type(uint112).max || y > type(uint112).max)
            revert ReserveOverflow();
        reserve0 = uint112(x);
        reserve1 = uint112(y);
        emit Sync(reserve0, reserve1);
    }

    /// @dev LP 不允许直接转给池，退出时只销毁调用者明确交付的份额。
    function _update(
        address from,
        address to,
        uint256 value
    ) internal override {
        if (to == address(this)) revert InvalidRecipient();
        super._update(from, to, value);
    }
    function _collect(address asset, uint256 amount) private {
        IERC20 token = IERC20(asset);
        uint256 beforeBalance = token.balanceOf(address(this));
        token.safeTransferFrom(msg.sender, address(this), amount);
        if (token.balanceOf(address(this)) != beforeBalance + amount)
            revert InvalidInput();
    }
    /// @dev 转出后核对收款人余额，避免将扣税代币的名义金额用于滑点检查。
    function _pay(address asset, address to, uint256 amount) private {
        IERC20 token = IERC20(asset);
        uint256 beforeBalance = token.balanceOf(to);
        token.safeTransfer(to, amount);
        if (token.balanceOf(to) != beforeBalance + amount)
            revert InvalidInput();
    }
    /// @notice 为本次双边净转入量铸造 LP。首笔永久锁定 1000 个最小份额以抑制份额膨胀。
    /// @param to 接收新份额的地址。
    function mint(
        address to,
        uint256 a,
        uint256 b
    ) external nonReentrant returns (uint256 liquidity) {
        _collect(token0, a);
        _collect(token1, b);
        (uint256 x, uint256 y) = _balances();
        if (x > type(uint112).max || y > type(uint112).max)
            revert ReserveOverflow();

        uint256 supply = totalSupply();
        if (supply == 0) {
            uint256 root = Math.sqrt(a * b);
            if (root <= MINIMUM_LIQUIDITY)
                revert AMMLibrary.InsufficientLiquidity();
            _mint(address(1), MINIMUM_LIQUIDITY);
            liquidity = root - MINIMUM_LIQUIDITY;
        } else {
            liquidity = Math.min(
                (a * supply) / reserve0,
                (b * supply) / reserve1
            );
            if (liquidity == 0) revert AMMLibrary.InsufficientLiquidity();
        }
        _mint(to, liquidity);
        _sync();
        emit Mint(to, a, b, liquidity);
    }
    /// @notice 销毁调用方持有的指定数量 LP，按实际余额返还两种代币，包含累计手续费。
    /// @return a token0 返还量
    /// @return b token1 返还量
    function burn(
        address to,
        uint256 shares
    ) external nonReentrant returns (uint256 a, uint256 b) {
        if (shares == 0 || shares > balanceOf(msg.sender))
            revert InvalidInput();
        (uint256 x, uint256 y) = _balances();
        a = Math.mulDiv(shares, x, totalSupply());
        b = Math.mulDiv(shares, y, totalSupply());
        if (a == 0 || b == 0) revert AMMLibrary.InsufficientLiquidity();
        _burn(msg.sender, shares);
        _pay(token0, to, a);
        _pay(token1, to, b);
        _sync();
        emit Burn(to, a, b, shares);
    }
    /// @notice 使用已到账的输入结算单跳兑换，全部手续费留给 LP。
    /// @dev 池自行核算输入并决定输出，调用方不能指定任意提取额。
    function swap(
        address tokenIn,
        address to,
        uint256 input
    ) external nonReentrant returns (uint256 output) {
        if (to == address(this) || to == token0 || to == token1)
            revert InvalidRecipient();
        if (tokenIn != token0 && tokenIn != token1) revert InvalidInput();
        bool forward = tokenIn == token0;
        (uint256 x, uint256 y) = forward
            ? (reserve0, reserve1)
            : (reserve1, reserve0);
        _collect(tokenIn, input);
        output = AMMLibrary.amountOut(input, x, y);
        _pay(forward ? token1 : token0, to, output);
        _sync();
        if (uint256(reserve0) * reserve1 < x * y) revert InvalidInput();
        emit Swap(to, tokenIn, input, output);
    }
}
