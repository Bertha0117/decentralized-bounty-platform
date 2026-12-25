// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Governor} from "@openzeppelin/contracts/governance/Governor.sol";
import {GovernorCountingSimple} from "@openzeppelin/contracts/governance/extensions/GovernorCountingSimple.sol";
import {GovernorVotes} from "@openzeppelin/contracts/governance/extensions/GovernorVotes.sol";
import {GovernorVotesQuorumFraction} from "@openzeppelin/contracts/governance/extensions/GovernorVotesQuorumFraction.sol";
import {IVotes} from "@openzeppelin/contracts/governance/utils/IVotes.sol";
import {BountyEscrow} from "../BountyEscrow.sol";

/// @notice BOUNTY governance and executable dispute settlement on the escrow.
contract BountyGovernor is Governor, GovernorCountingSimple, GovernorVotesQuorumFraction {
    error InvalidVotingToken();
    error WrongEscrowArbitrator();
    error TaskNotDisputed();
    error InvalidWorkerShare();

    constructor(IVotes bountyToken)
        Governor("BountyGovernor")
        GovernorVotes(bountyToken)
        GovernorVotesQuorumFraction(4)
    {
        if (address(bountyToken).code.length == 0) revert InvalidVotingToken();
    }

    function votingDelay() public pure override returns (uint256) {
        return 1;
    }

    function votingPeriod() public pure override returns (uint256) {
        return 30;
    }

    function proposalThreshold() public pure override returns (uint256) {
        return 100 * 10 ** 18;
    }

    /// @notice Propose an escrow payout. The ordinary Governor lifecycle executes it after passage.
    function proposeDisputeResolution(
        BountyEscrow escrow,
        uint256 taskId,
        uint16 workerBps,
        string calldata description
    ) external returns (uint256) {
        if (escrow.arbitrator() != address(this)) revert WrongEscrowArbitrator();
        if (escrow.getTask(taskId).status != BountyEscrow.Status.Disputed) revert TaskNotDisputed();
        if (workerBps > escrow.BPS_DENOMINATOR()) revert InvalidWorkerShare();

        address[] memory targets = new address[](1);
        targets[0] = address(escrow);
        uint256[] memory values = new uint256[](1);
        bytes[] memory calldatas = new bytes[](1);
        calldatas[0] = abi.encodeCall(BountyEscrow.resolveDispute, (taskId, workerBps));
        return propose(targets, values, calldatas, description);
    }
}
