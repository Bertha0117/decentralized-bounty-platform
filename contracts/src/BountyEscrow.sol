// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @notice Holds MockUSDC bounties and settles them through review or arbitration.
contract BountyEscrow is ReentrancyGuard {
    using SafeERC20 for IERC20;

    enum Status {
        Missing,
        Open,
        Claimed,
        Submitted,
        Disputed,
        Completed,
        Cancelled,
        Expired,
        Resolved
    }

    struct Task {
        address publisher;
        address worker;
        Status status;
        uint256 bounty;
        uint64 deadline;
        uint64 reviewEndsAt;
        bytes32 metadataId;
        bytes32 resultHash;
        bytes32 evidenceHash;
    }

    uint64 public constant REVIEW_PERIOD = 3 days;
    uint16 public constant BPS_DENOMINATOR = 10_000;

    IERC20 public immutable bountyToken;
    address public immutable arbitrator;

    uint256 public taskCount;
    mapping(uint256 taskId => Task) private tasks;
    mapping(address publisher => mapping(bytes32 metadataId => uint256 taskId)) public taskByMetadata;

    error InvalidConfiguration();
    error InvalidTaskInput();
    error MetadataAlreadyUsed();
    error InvalidState(Status actual);
    error Unauthorized();
    error DeadlineReached();
    error DeadlineNotReached();
    error InvalidHash();
    error InvalidSplit();

    event TaskCreated(
        uint256 indexed taskId, address indexed publisher, bytes32 indexed metadataId, uint256 bounty, uint64 deadline
    );
    event TaskClaimed(uint256 indexed taskId, address indexed worker);
    event WorkSubmitted(uint256 indexed taskId, address indexed worker, bytes32 resultHash, uint64 reviewEndsAt);
    event TaskCompleted(uint256 indexed taskId, address indexed worker, uint256 amount);
    event TaskCancelled(uint256 indexed taskId, address indexed publisher, uint256 refund);
    event TaskExpired(uint256 indexed taskId, address indexed publisher, uint256 refund);
    event DisputeOpened(uint256 indexed taskId, address indexed openedBy, bytes32 evidenceHash);
    event DisputeResolved(uint256 indexed taskId, uint16 workerBps, uint256 workerAmount, uint256 publisherRefund);

    constructor(IERC20 mockUSDC, address arbitratorAddress) {
        if (address(mockUSDC).code.length == 0 || arbitratorAddress == address(0)) {
            revert InvalidConfiguration();
        }
        bountyToken = mockUSDC;
        arbitrator = arbitratorAddress;
    }

    function getTask(uint256 taskId) external view returns (Task memory) {
        return tasks[taskId];
    }

    /// @param metadataId Publisher-scoped identifier linking this task to its off-chain draft.
    function createTask(bytes32 metadataId, uint256 bounty, uint64 deadline)
        external
        nonReentrant
        returns (uint256 taskId)
    {
        if (metadataId == bytes32(0) || bounty == 0 || deadline <= block.timestamp) revert InvalidTaskInput();
        if (taskByMetadata[msg.sender][metadataId] != 0) revert MetadataAlreadyUsed();

        taskId = ++taskCount;
        Task storage task = tasks[taskId];
        task.publisher = msg.sender;
        task.status = Status.Open;
        task.bounty = bounty;
        task.deadline = deadline;
        task.metadataId = metadataId;
        taskByMetadata[msg.sender][metadataId] = taskId;

        bountyToken.safeTransferFrom(msg.sender, address(this), bounty);
        emit TaskCreated(taskId, msg.sender, metadataId, bounty, deadline);
    }

    function claimTask(uint256 taskId) external {
        Task storage task = tasks[taskId];
        if (task.status != Status.Open) revert InvalidState(task.status);
        if (msg.sender == task.publisher) revert Unauthorized();
        if (block.timestamp >= task.deadline) revert DeadlineReached();

        task.worker = msg.sender;
        task.status = Status.Claimed;
        emit TaskClaimed(taskId, msg.sender);
    }

    function submitWork(uint256 taskId, bytes32 resultHash) external {
        Task storage task = tasks[taskId];
        if (task.status != Status.Claimed) revert InvalidState(task.status);
        if (msg.sender != task.worker) revert Unauthorized();
        if (block.timestamp >= task.deadline) revert DeadlineReached();
        if (resultHash == bytes32(0)) revert InvalidHash();

        task.resultHash = resultHash;
        task.reviewEndsAt = uint64(block.timestamp) + REVIEW_PERIOD;
        task.status = Status.Submitted;
        emit WorkSubmitted(taskId, msg.sender, resultHash, task.reviewEndsAt);
    }

    function approveWork(uint256 taskId) external nonReentrant {
        Task storage task = tasks[taskId];
        if (task.status != Status.Submitted) revert InvalidState(task.status);
        if (msg.sender != task.publisher) revert Unauthorized();
        _payWorker(taskId, task);
    }

    /// @notice The worker may collect a submitted bounty after an undisputed review period.
    function claimAfterReview(uint256 taskId) external nonReentrant {
        Task storage task = tasks[taskId];
        if (task.status != Status.Submitted) revert InvalidState(task.status);
        if (msg.sender != task.worker) revert Unauthorized();
        if (block.timestamp < task.reviewEndsAt) revert DeadlineNotReached();
        _payWorker(taskId, task);
    }

    function cancelTask(uint256 taskId) external nonReentrant {
        Task storage task = tasks[taskId];
        if (task.status != Status.Open) revert InvalidState(task.status);
        if (msg.sender != task.publisher) revert Unauthorized();

        task.status = Status.Cancelled;
        bountyToken.safeTransfer(task.publisher, task.bounty);
        emit TaskCancelled(taskId, task.publisher, task.bounty);
    }

    /// @notice Anyone may trigger the refund of an expired task with no submitted work.
    function refundExpired(uint256 taskId) external nonReentrant {
        Task storage task = tasks[taskId];
        if (task.status != Status.Open && task.status != Status.Claimed) revert InvalidState(task.status);
        if (block.timestamp < task.deadline) revert DeadlineNotReached();

        task.status = Status.Expired;
        bountyToken.safeTransfer(task.publisher, task.bounty);
        emit TaskExpired(taskId, task.publisher, task.bounty);
    }

    function openDispute(uint256 taskId, bytes32 evidenceHash) external {
        Task storage task = tasks[taskId];
        if (task.status != Status.Submitted) revert InvalidState(task.status);
        if (msg.sender != task.publisher && msg.sender != task.worker) revert Unauthorized();
        if (block.timestamp >= task.reviewEndsAt) revert DeadlineReached();
        if (evidenceHash == bytes32(0)) revert InvalidHash();

        task.evidenceHash = evidenceHash;
        task.status = Status.Disputed;
        emit DisputeOpened(taskId, msg.sender, evidenceHash);
    }

    /// @param workerBps Worker's share in basis points. Rounding remainder goes to the publisher.
    function resolveDispute(uint256 taskId, uint16 workerBps) external nonReentrant {
        if (msg.sender != arbitrator) revert Unauthorized();
        Task storage task = tasks[taskId];
        if (task.status != Status.Disputed) revert InvalidState(task.status);
        if (workerBps > BPS_DENOMINATOR) revert InvalidSplit();

        uint256 workerAmount = Math.mulDiv(task.bounty, workerBps, BPS_DENOMINATOR);
        uint256 publisherRefund = task.bounty - workerAmount;
        task.status = Status.Resolved;

        if (workerAmount != 0) bountyToken.safeTransfer(task.worker, workerAmount);
        if (publisherRefund != 0) bountyToken.safeTransfer(task.publisher, publisherRefund);
        emit DisputeResolved(taskId, workerBps, workerAmount, publisherRefund);
    }

    function _payWorker(uint256 taskId, Task storage task) private {
        task.status = Status.Completed;
        bountyToken.safeTransfer(task.worker, task.bounty);
        emit TaskCompleted(taskId, task.worker, task.bounty);
    }
}
