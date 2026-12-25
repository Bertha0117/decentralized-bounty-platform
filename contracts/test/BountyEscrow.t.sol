// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {BountyEscrow} from "../src/BountyEscrow.sol";

contract BountyEscrowTest {
    function testDeploys() public {
        BountyEscrow escrow = new BountyEscrow();
        require(address(escrow).code.length > 0, "escrow deployment failed");
    }
}
