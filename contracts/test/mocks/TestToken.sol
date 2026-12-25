// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
/// @notice 仅供本地测试模拟不同精度，不参与正式部署。
contract TestToken is ERC20 {
    uint8 private immutable precision;
    constructor(uint8 digits) ERC20("Test Asset", "TEST") {
        precision = digits;
        _mint(msg.sender, 10000000 * 10 ** uint256(digits));
    }
    function decimals() public view override returns (uint8) {
        return precision;
    }
}
