// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;
/// @notice AMMPair 的外部调用与事件接口。金额使用代币最小单位，时间使用 Unix 秒。
interface IAMMPair {
    error ERC20InsufficientAllowance(
        address spender,
        uint256 allowance,
        uint256 needed
    );
    error ERC20InsufficientBalance(
        address sender,
        uint256 balance,
        uint256 needed
    );
    error ERC20InvalidApprover(address approver);
    error ERC20InvalidReceiver(address receiver);
    error ERC20InvalidSender(address sender);
    error ERC20InvalidSpender(address spender);
    error InsufficientLiquidity();
    error InvalidAmount();
    error InvalidInput();
    error InvalidRecipient();
    error ReentrancyGuardReentrantCall();
    error ReserveOverflow();
    error SafeERC20FailedOperation(address token);
    event Approval(
        address indexed owner,
        address indexed spender,
        uint256 value
    );
    event Burn(
        address indexed recipient,
        uint256 amount0,
        uint256 amount1,
        uint256 liquidity
    );
    event Mint(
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
    event Sync(uint112 reserve0, uint112 reserve1);
    event Transfer(address indexed from, address indexed to, uint256 value);
    function MINIMUM_LIQUIDITY() external view returns (uint256);
    function allowance(
        address owner,
        address spender
    ) external view returns (uint256);
    function approve(address spender, uint256 value) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
    function burn(
        address to,
        uint256 shares
    ) external returns (uint256 a, uint256 b);
    function decimals() external view returns (uint8);
    function factory() external view returns (address);
    function getReserves() external view returns (uint112, uint112);
    function mint(
        address to,
        uint256 a,
        uint256 b
    ) external returns (uint256 liquidity);
    function name() external view returns (string memory);
    function swap(
        address tokenIn,
        address to,
        uint256 input
    ) external returns (uint256 output);
    function symbol() external view returns (string memory);
    function token0() external view returns (address);
    function token1() external view returns (address);
    function totalSupply() external view returns (uint256);
    function transfer(address to, uint256 value) external returns (bool);
    function transferFrom(
        address from,
        address to,
        uint256 value
    ) external returns (bool);
}
