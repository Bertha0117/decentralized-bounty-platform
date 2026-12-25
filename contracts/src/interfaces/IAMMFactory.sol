// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;
/// @notice AMMFactory 的外部调用与事件接口。金额使用代币最小单位，时间使用 Unix 秒。
interface IAMMFactory {
    error InvalidTokens();
    error PairExists();
    event PairCreated(
        address indexed token0,
        address indexed token1,
        address pair
    );
    function allPairs(uint256) external view returns (address);
    function allPairsLength() external view returns (uint256);
    function createPair(address a, address b) external returns (address pair);
    function getPair(address, address) external view returns (address);
}
