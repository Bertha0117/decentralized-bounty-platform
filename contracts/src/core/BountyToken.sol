// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC20Votes} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Votes.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";

/// @notice Fixed-supply BOUNTY with delegated, checkpointed voting power.
contract BountyToken is ERC20Votes {
    uint256 private constant INITIAL_SUPPLY = 100_000 * 10 ** 18;

    constructor() ERC20("Bounty Token", "BOUNTY") EIP712("Bounty Token", "1") {
        _mint(msg.sender, INITIAL_SUPPLY);
    }
}
