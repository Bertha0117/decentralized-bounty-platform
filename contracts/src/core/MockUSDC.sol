// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice Simulated stablecoin for the course project's test environments.
contract MockUSDC is ERC20, Ownable {
    uint256 private constant INITIAL_SUPPLY = 100_000 * 10 ** 6;

    constructor() ERC20("Mock USDC", "mUSDC") Ownable(msg.sender) {
        _mint(msg.sender, INITIAL_SUPPLY);
    }

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    /// @param amount Amount in the smallest token unit (10^-6 mUSDC).
    function mint(address to, uint256 amount) external onlyOwner {
        _mint(to, amount);
    }
}
