// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;
/// @notice AMMRouter 的外部调用与事件接口。金额使用代币最小单位，时间使用 Unix 秒。
interface IAMMRouter {
    error Expired();
    error InsufficientLiquidity();
    error InvalidAmount();
    error MissingPair();
    error ReentrancyGuardReentrantCall();
    error SafeERC20FailedOperation(address token);
    error Slippage();
    function addLiquidity(
        address a,
        address b,
        uint256 maxA,
        uint256 maxB,
        uint256 minA,
        uint256 minB,
        uint256 deadline
    ) external returns (uint256 amountA, uint256 amountB, uint256 shares);
    function factory() external view returns (address);
    function getAmountOut(
        address a,
        address b,
        uint256 input
    ) external view returns (uint256);
    function getReserves(
        address a,
        address b
    ) external view returns (uint256, uint256);
    function previewLiquidity(
        address a,
        address b,
        uint256 maxA,
        uint256 maxB
    ) external view returns (uint256 shares);
    function quoteLiquidity(
        address a,
        address b,
        uint256 maxA,
        uint256 maxB
    ) external view returns (uint256, uint256);
    function removeLiquidity(
        address a,
        address b,
        uint256 shares,
        uint256 minA,
        uint256 minB,
        uint256 deadline
    ) external returns (uint256 amountA, uint256 amountB);
    function swapExactTokensForTokens(
        address a,
        address b,
        uint256 input,
        uint256 minOut,
        uint256 deadline
    ) external returns (uint256 output);
}
