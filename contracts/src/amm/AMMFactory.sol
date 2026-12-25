// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {AMMPair} from "./AMMPair.sol";
/// @notice 公开创建标准 ERC20 交易对，同一对资产正反向共用一个池。
contract AMMFactory {
    mapping(address => mapping(address => address)) public getPair;
    address[] public allPairs;
    event PairCreated(
        address indexed token0,
        address indexed token1,
        address pair
    );
    error InvalidTokens();
    error PairExists();
    /// @notice 供索引服务结合 allPairs(index) 分页读取。
    function allPairsLength() external view returns (uint256) {
        return allPairs.length;
    }
    /// @notice 按地址升序确定 token0 和 token1。创建时不转移资金。
    function createPair(address a, address b) external returns (address pair) {
        if (a == b || a.code.length == 0 || b.code.length == 0)
            revert InvalidTokens();
        if (getPair[a][b] != address(0)) revert PairExists();
        (address first, address second) = a < b ? (a, b) : (b, a);
        pair = address(new AMMPair(first, second));
        getPair[a][b] = pair;
        getPair[b][a] = pair;
        allPairs.push(pair);
        emit PairCreated(first, second, pair);
    }
}
