// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {BountyEscrow} from "../src/BountyEscrow.sol";
import {MockUSDC} from "../src/core/MockUSDC.sol";

contract BountyEscrowTest {
    function testDeploysWithExpectedConfiguration() public {
        MockUSDC cash = new MockUSDC();
        BountyEscrow escrow = new BountyEscrow(cash, address(this));

        require(address(escrow.bountyToken()) == address(cash), "unexpected bounty token");
        require(escrow.arbitrator() == address(this), "unexpected arbitrator");
    }
}
