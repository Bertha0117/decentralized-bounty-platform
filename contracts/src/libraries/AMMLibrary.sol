// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
/// @notice 所有金额均使用各自代币的最小单位。储备上限使两个储备的乘积可放入 uint256。
library AMMLibrary {
    error InvalidAmount();
    error InsufficientLiquidity();
    /// @notice 给定实际输入，扣除千分之三手续费后计算可获得的最大整数输出。
    /// @dev 仅在最后一步向下取整，避免先计算手续费对小额订单造成额外误差。
    function amountOut(
        uint256 input,
        uint256 reserveIn,
        uint256 reserveOut
    ) internal pure returns (uint256 output) {
        if (input == 0 || input > type(uint112).max) revert InvalidAmount();
        if (reserveIn == 0 || reserveOut == 0) revert InsufficientLiquidity();
        uint256 weighted = input * 997;
        output = (weighted * reserveOut) / (reserveIn * 1000 + weighted);
        if (output == 0) revert InsufficientLiquidity();
    }
    /// @notice 依据当前比例匹配双边投入，剩余部分留在用户钱包。首次建池由首位提供者定价。
    function amounts(
        uint256 a,
        uint256 b,
        uint256 x,
        uint256 y
    ) internal pure returns (uint256, uint256) {
        if (a == 0 || b == 0 || a > type(uint112).max || b > type(uint112).max)
            revert InvalidAmount();
        if (x == 0 && y == 0) return (a, b);
        if (x == 0 || y == 0) revert InsufficientLiquidity();
        uint256 optimalB = (a * y) / x;
        if (optimalB <= b) return (a, optimalB);
        return ((b * x) / y, b);
    }
}
