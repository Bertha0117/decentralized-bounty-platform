// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;
/// @notice Staking 的外部调用与事件接口。金额使用代币最小单位，时间使用 Unix 秒。
interface IStaking {
    error InvalidAmount();
    error OwnableInvalidOwner(address owner);
    error OwnableUnauthorizedAccount(address account);
    error ReentrancyGuardReentrantCall();
    error SafeERC20FailedOperation(address token);
    error UnsupportedToken();
    event OwnershipTransferStarted(
        address indexed previousOwner,
        address indexed newOwner
    );
    event OwnershipTransferred(
        address indexed previousOwner,
        address indexed newOwner
    );
    event RewardPaid(address indexed user, uint256 amount);
    event RewardsFunded(address indexed funder, uint256 amount);
    event Staked(address indexed user, uint256 amount);
    event Unstaked(address indexed user, uint256 amount);
    function acceptOwnership() external;
    function aprBps() external view returns (uint256);
    function availableRewards() external view returns (uint256);
    function claim() external returns (uint256 reward);
    function earned(address user) external view returns (uint256);
    function fundRewards(uint256 amount) external;
    function lastUpdate() external view returns (uint256);
    function owner() external view returns (address);
    function pendingOwner() external view returns (address);
    function renounceOwnership() external;
    function stake(uint256 amount) external;
    function stakedBalance(address) external view returns (uint256);
    function stakingDuration(address user) external view returns (uint256);
    function token() external view returns (address);
    function totalStaked() external view returns (uint256);
    function transferOwnership(address newOwner) external;
    function unstake(uint256 amount) external;
}
