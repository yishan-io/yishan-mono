import { StatusCodes } from "http-status-codes";

export class AppError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly details?: Record<string, unknown>,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "AppError";
  }
}

export type ValidationIssue = {
  path: string;
  message: string;
  code: string;
};

export class UserNotFoundByEmailError extends AppError {
  constructor(email: string) {
    super("No user found with that email address", StatusCodes.NOT_FOUND, "USER_NOT_FOUND_BY_EMAIL", { email });
    this.name = "UserNotFoundByEmailError";
  }
}

export class OrganizationInviteAlreadyPendingError extends AppError {
  constructor(email: string) {
    super(
      "An invitation for this email address is already pending",
      StatusCodes.CONFLICT,
      "ORGANIZATION_INVITE_ALREADY_PENDING",
      { email },
    );
    this.name = "OrganizationInviteAlreadyPendingError";
  }
}

export class OrganizationInviteNotFoundError extends AppError {
  constructor() {
    super("Organization invitation not found", StatusCodes.NOT_FOUND, "ORGANIZATION_INVITE_NOT_FOUND");
    this.name = "OrganizationInviteNotFoundError";
  }
}

export class InvalidOrganizationMembersError extends AppError {
  constructor(readonly missingUserIds: string[]) {
    super("One or more member users do not exist", StatusCodes.BAD_REQUEST, "INVALID_ORGANIZATION_MEMBERS", {
      missingUserIds,
    });
    this.name = "InvalidOrganizationMembersError";
  }
}

export class OrganizationNotFoundError extends AppError {
  constructor(organizationId: string) {
    super("Organization not found", StatusCodes.NOT_FOUND, "ORGANIZATION_NOT_FOUND", {
      organizationId,
    });
    this.name = "OrganizationNotFoundError";
  }
}

export class OrganizationOwnerRequiredError extends AppError {
  constructor() {
    super(
      "Only organization owners can delete this organization",
      StatusCodes.FORBIDDEN,
      "ORGANIZATION_OWNER_REQUIRED",
    );
    this.name = "OrganizationOwnerRequiredError";
  }
}

export class OrganizationManageMembersPermissionRequiredError extends AppError {
  constructor() {
    super(
      "Only organization owners or admins can manage members",
      StatusCodes.FORBIDDEN,
      "ORGANIZATION_MANAGE_MEMBERS_PERMISSION_REQUIRED",
    );
    this.name = "OrganizationManageMembersPermissionRequiredError";
  }
}

export class InvalidOrganizationMemberRoleError extends AppError {
  constructor(role: string) {
    super("Invalid organization member role", StatusCodes.BAD_REQUEST, "INVALID_ORGANIZATION_MEMBER_ROLE", {
      role,
      allowedRoles: ["member", "admin"],
    });
    this.name = "InvalidOrganizationMemberRoleError";
  }
}

export class OrganizationMemberAlreadyExistsError extends AppError {
  constructor(userId: string) {
    super("User is already a member of this organization", StatusCodes.CONFLICT, "ORGANIZATION_MEMBER_ALREADY_EXISTS", {
      userId,
    });
    this.name = "OrganizationMemberAlreadyExistsError";
  }
}

export class OrganizationMemberNotFoundError extends AppError {
  constructor(userId: string) {
    super("Organization member not found", StatusCodes.NOT_FOUND, "ORGANIZATION_MEMBER_NOT_FOUND", { userId });
    this.name = "OrganizationMemberNotFoundError";
  }
}

export class OrganizationOwnerRemovalNotAllowedError extends AppError {
  constructor() {
    super(
      "Organization owners cannot be removed. Delete the organization instead.",
      StatusCodes.BAD_REQUEST,
      "ORGANIZATION_OWNER_REMOVAL_NOT_ALLOWED",
    );
    this.name = "OrganizationOwnerRemovalNotAllowedError";
  }
}

export class OrganizationLastOwnerLeaveError extends AppError {
  constructor() {
    super(
      "You are the last owner of this organization. Transfer ownership to another member before leaving.",
      StatusCodes.CONFLICT,
      "ORGANIZATION_LAST_OWNER_LEAVE",
    );
    this.name = "OrganizationLastOwnerLeaveError";
  }
}

export class ValidationError extends AppError {
  constructor(issues: ValidationIssue[]) {
    super("Invalid request payload", StatusCodes.BAD_REQUEST, "VALIDATION_ERROR", { issues });
    this.name = "ValidationError";
  }
}

export class NodeNotFoundError extends AppError {
  constructor(nodeId: string) {
    super("Node not found", StatusCodes.NOT_FOUND, "NODE_NOT_FOUND", { nodeId });
    this.name = "NodeNotFoundError";
  }
}

export class RemoteNodeOrganizationRequiredError extends AppError {
  constructor() {
    super("remote nodes require an organization", StatusCodes.BAD_REQUEST, "REMOTE_NODE_ORGANIZATION_REQUIRED");
    this.name = "RemoteNodeOrganizationRequiredError";
  }
}

export class LocalNodeOrganizationNotAllowedError extends AppError {
  constructor() {
    super(
      "local nodes cannot be attached to an organization",
      StatusCodes.BAD_REQUEST,
      "LOCAL_NODE_ORGANIZATION_NOT_ALLOWED",
    );
    this.name = "LocalNodeOrganizationNotAllowedError";
  }
}

export class OrganizationNodePermissionRequiredError extends AppError {
  constructor() {
    super(
      "Only organization owners or admins can manage remote nodes",
      StatusCodes.FORBIDDEN,
      "ORGANIZATION_NODE_PERMISSION_REQUIRED",
    );
    this.name = "OrganizationNodePermissionRequiredError";
  }
}

export class NodeDeletePermissionRequiredError extends AppError {
  constructor() {
    super("You do not have permission to delete this node", StatusCodes.FORBIDDEN, "NODE_DELETE_PERMISSION_REQUIRED");
    this.name = "NodeDeletePermissionRequiredError";
  }
}

export class ManagedNodeUnregisterNotAllowedError extends AppError {
  constructor() {
    super("Managed nodes cannot be unregistered", StatusCodes.FORBIDDEN, "MANAGED_NODE_UNREGISTER_NOT_ALLOWED");
    this.name = "ManagedNodeUnregisterNotAllowedError";
  }
}

export class NodeScopeUpdatePermissionRequiredError extends AppError {
  constructor() {
    super(
      "You do not have permission to change this node's scope",
      StatusCodes.FORBIDDEN,
      "NODE_SCOPE_UPDATE_PERMISSION_REQUIRED",
    );
    this.name = "NodeScopeUpdatePermissionRequiredError";
  }
}

export class OrganizationDefaultDeleteNotAllowedError extends AppError {
  constructor(organizationId: string) {
    super(
      "The default organization cannot be deleted",
      StatusCodes.CONFLICT,
      "ORGANIZATION_DEFAULT_DELETE_NOT_ALLOWED",
      { organizationId },
    );
    this.name = "OrganizationDefaultDeleteNotAllowedError";
  }
}

export class DatabaseBindingMissingError extends AppError {
  constructor() {
    super("The DB (D1) binding is not configured", StatusCodes.INTERNAL_SERVER_ERROR, "DATABASE_BINDING_MISSING");
    this.name = "DatabaseBindingMissingError";
  }
}

export class OrganizationMembershipRequiredError extends AppError {
  constructor() {
    super("You are not a member of this organization", StatusCodes.FORBIDDEN, "ORGANIZATION_MEMBERSHIP_REQUIRED");
    this.name = "OrganizationMembershipRequiredError";
  }
}

export class ProjectInvalidGitUrlError extends AppError {
  constructor(repoUrl: string) {
    super("Invalid project repoUrl", StatusCodes.BAD_REQUEST, "PROJECT_INVALID_GIT_URL", { repoUrl });
    this.name = "ProjectInvalidGitUrlError";
  }
}

/** Indicates that only a git-local project can be promoted to a remote Git project. */
export class ProjectPromotionInvalidSourceTypeError extends AppError {
  constructor(projectId: string, sourceType: string) {
    super("Only git-local projects can be promoted", StatusCodes.CONFLICT, "PROJECT_PROMOTION_INVALID_SOURCE_TYPE", {
      projectId,
      sourceType,
    });
    this.name = "ProjectPromotionInvalidSourceTypeError";
  }
}

/** Indicates that a git-local project promotion could not be completed. */
export class ProjectPromotionFailedError extends AppError {
  constructor(cause?: unknown) {
    super(
      "Failed to promote project to Git",
      StatusCodes.INTERNAL_SERVER_ERROR,
      "PROJECT_PROMOTION_FAILED",
      undefined,
      cause === undefined ? undefined : { cause },
    );
    this.name = "ProjectPromotionFailedError";
  }
}

export class ProjectNotFoundError extends AppError {
  constructor(projectId: string) {
    super("Project not found", StatusCodes.NOT_FOUND, "PROJECT_NOT_FOUND", { projectId });
    this.name = "ProjectNotFoundError";
  }
}

/** Indicates that a project already exists for the Git identity in its organization. */
export class ProjectAlreadyExistsError extends AppError {
  constructor(details: { organizationId: string; repoProvider: string | null; repoKey: string | null }) {
    super("Project already exists", StatusCodes.CONFLICT, "PROJECT_ALREADY_EXISTS", details);
    this.name = "ProjectAlreadyExistsError";
  }
}

/** Indicates that a project task prefix is already assigned in its organization. */
export class ProjectTaskPrefixAlreadyExistsError extends AppError {
  constructor(organizationId: string, taskPrefix: string) {
    super("Project task prefix already exists", StatusCodes.CONFLICT, "PROJECT_TASK_PREFIX_ALREADY_EXISTS", {
      organizationId,
      taskPrefix,
    });
    this.name = "ProjectTaskPrefixAlreadyExistsError";
  }
}

/** Indicates that the project database insert failed without a duplicate Git identity conflict. */
export class ProjectCreateFailedError extends AppError {
  constructor(cause?: unknown) {
    super(
      "Failed to create project",
      StatusCodes.INTERNAL_SERVER_ERROR,
      "PROJECT_CREATE_FAILED",
      undefined,
      cause === undefined ? undefined : { cause },
    );
    this.name = "ProjectCreateFailedError";
  }
}

/** Indicates that a Local Task key could not be allocated atomically. */
export class LocalTaskKeyAllocationFailedError extends AppError {
  constructor(scope: "project" | "personal", cause?: unknown) {
    super(
      "Failed to allocate Local Task key",
      StatusCodes.INTERNAL_SERVER_ERROR,
      "LOCAL_TASK_KEY_ALLOCATION_FAILED",
      { scope },
      cause === undefined ? undefined : { cause },
    );
    this.name = "LocalTaskKeyAllocationFailedError";
  }
}

/** Indicates that a project task prefix could not be ensured. */
export class ProjectTaskPrefixEnsureFailedError extends AppError {
  constructor(cause?: unknown) {
    super(
      "Failed to ensure project task prefix",
      StatusCodes.INTERNAL_SERVER_ERROR,
      "PROJECT_TASK_PREFIX_ENSURE_FAILED",
      undefined,
      cause === undefined ? undefined : { cause },
    );
    this.name = "ProjectTaskPrefixEnsureFailedError";
  }
}

/** Indicates that every deterministic legacy-project prefix candidate is occupied. */
export class ProjectTaskPrefixAllocationExhaustedError extends AppError {
  constructor(projectId: string) {
    super(
      "Unable to allocate a task prefix for this project",
      StatusCodes.CONFLICT,
      "PROJECT_TASK_PREFIX_ALLOCATION_EXHAUSTED",
      { projectId },
    );
    this.name = "ProjectTaskPrefixAllocationExhaustedError";
  }
}

export class WorkspaceNodeNotFoundError extends AppError {
  constructor(nodeId: string) {
    super("Node not found", StatusCodes.BAD_REQUEST, "WORKSPACE_NODE_NOT_FOUND", { nodeId });
    this.name = "WorkspaceNodeNotFoundError";
  }
}

export class WorkspaceLocalNodeScopeInvalidError extends AppError {
  constructor(nodeId: string) {
    super("Workspaces require a private scope node", StatusCodes.BAD_REQUEST, "WORKSPACE_LOCAL_NODE_SCOPE_INVALID", {
      nodeId,
    });
    this.name = "WorkspaceLocalNodeScopeInvalidError";
  }
}

export class WorkspaceLocalNodePermissionRequiredError extends AppError {
  constructor() {
    super(
      "You do not have permission to use this local node",
      StatusCodes.FORBIDDEN,
      "WORKSPACE_LOCAL_NODE_PERMISSION_REQUIRED",
    );
    this.name = "WorkspaceLocalNodePermissionRequiredError";
  }
}

export class WorkspaceBranchRequiredError extends AppError {
  constructor() {
    super("Worktree workspaces require branch", StatusCodes.BAD_REQUEST, "WORKSPACE_BRANCH_REQUIRED");
    this.name = "WorkspaceBranchRequiredError";
  }
}

export class WorkspaceAlreadyExistsError extends AppError {
  constructor(details: { projectId: string; nodeId: string; kind: string; branch: string | null }) {
    super("Workspace already exists", StatusCodes.CONFLICT, "WORKSPACE_ALREADY_EXISTS", details);
    this.name = "WorkspaceAlreadyExistsError";
  }
}

export class WorkspaceCreateFailedError extends AppError {
  constructor() {
    super("Failed to create workspace", StatusCodes.INTERNAL_SERVER_ERROR, "WORKSPACE_CREATE_FAILED");
    this.name = "WorkspaceCreateFailedError";
  }
}

export class PrimaryWorkspaceCloseNotAllowedError extends AppError {
  constructor(workspaceId: string) {
    super("Primary workspace cannot be closed", StatusCodes.BAD_REQUEST, "PRIMARY_WORKSPACE_CLOSE_NOT_ALLOWED", {
      workspaceId,
    });
    this.name = "PrimaryWorkspaceCloseNotAllowedError";
  }
}

export class WorkspaceNotFoundError extends AppError {
  constructor(details: Record<string, unknown>) {
    super("Workspace not found", StatusCodes.NOT_FOUND, "WORKSPACE_NOT_FOUND", details);
    this.name = "WorkspaceNotFoundError";
  }
}

export class ScheduledJobNotFoundError extends AppError {
  constructor(jobId: string) {
    super("Scheduled job not found", StatusCodes.NOT_FOUND, "SCHEDULED_JOB_NOT_FOUND", { jobId });
    this.name = "ScheduledJobNotFoundError";
  }
}

export class ScheduledJobClaimUnavailableError extends AppError {
  constructor() {
    super("Scheduled job occurrence is no longer claimable", StatusCodes.CONFLICT, "SCHEDULED_JOB_CLAIM_UNAVAILABLE");
    this.name = "ScheduledJobClaimUnavailableError";
  }
}

export class ScheduledJobInvalidCronError extends AppError {
  constructor(cronExpression: string, reason: string) {
    super("Invalid cron expression", StatusCodes.BAD_REQUEST, "SCHEDULED_JOB_INVALID_CRON", {
      cronExpression,
      reason,
    });
    this.name = "ScheduledJobInvalidCronError";
  }
}

export class ScheduledJobInvalidTimezoneError extends AppError {
  constructor(timezone: string, reason: string) {
    super("Invalid timezone", StatusCodes.BAD_REQUEST, "SCHEDULED_JOB_INVALID_TIMEZONE", {
      timezone,
      reason,
    });
    this.name = "ScheduledJobInvalidTimezoneError";
  }
}

export class UnauthorizedError extends AppError {
  constructor() {
    super("Unauthorized", StatusCodes.UNAUTHORIZED, "UNAUTHORIZED");
    this.name = "UnauthorizedError";
  }
}

export class InvalidOAuthCallbackError extends AppError {
  constructor(reason: string) {
    super("Invalid OAuth callback payload", StatusCodes.BAD_REQUEST, "INVALID_OAUTH_CALLBACK", { reason });
    this.name = "InvalidOAuthCallbackError";
  }
}

export class OAuthStateMismatchError extends AppError {
  constructor() {
    super("OAuth state mismatch", StatusCodes.BAD_REQUEST, "OAUTH_STATE_MISMATCH");
    this.name = "OAuthStateMismatchError";
  }
}

export class ProviderEmailNotVerifiedError extends AppError {
  constructor() {
    super("Provider email must be verified", StatusCodes.BAD_REQUEST, "PROVIDER_EMAIL_NOT_VERIFIED");
    this.name = "ProviderEmailNotVerifiedError";
  }
}

export class InvalidMobileAuthRequestError extends AppError {
  constructor(reason: string) {
    super("Invalid mobile sign-in request", StatusCodes.BAD_REQUEST, "INVALID_MOBILE_AUTH_REQUEST", { reason });
    this.name = "InvalidMobileAuthRequestError";
  }
}

export class InvalidMobileAuthCodeError extends AppError {
  constructor() {
    super("Invalid or expired mobile sign-in code", StatusCodes.BAD_REQUEST, "INVALID_MOBILE_AUTH_CODE");
    this.name = "InvalidMobileAuthCodeError";
  }
}

export class UnsupportedOAuthProviderError extends AppError {
  constructor(provider: string) {
    super("Unsupported OAuth provider", StatusCodes.BAD_REQUEST, "UNSUPPORTED_OAUTH_PROVIDER", { provider });
    this.name = "UnsupportedOAuthProviderError";
  }
}

export class ScheduledJobRunTransitionUnavailableError extends AppError {
  constructor() {
    super(
      "Scheduled job run transition is no longer allowed",
      StatusCodes.CONFLICT,
      "SCHEDULED_JOB_RUN_TRANSITION_UNAVAILABLE",
    );
    this.name = "ScheduledJobRunTransitionUnavailableError";
  }
}

export class ScheduledJobRunNotFoundError extends AppError {
  constructor(runId: string) {
    super("Scheduled job run not found", StatusCodes.NOT_FOUND, "SCHEDULED_JOB_RUN_NOT_FOUND", { runId });
    this.name = "ScheduledJobRunNotFoundError";
  }
}

export class SpeechToTextInvalidAudioError extends AppError {
  constructor() {
    super("Audio file is required", StatusCodes.BAD_REQUEST, "SPEECH_TO_TEXT_INVALID_AUDIO");
    this.name = "SpeechToTextInvalidAudioError";
  }
}

export class SpeechToTextTranscriptionFailedError extends AppError {
  constructor(details?: Record<string, unknown>) {
    super("Failed to transcribe audio", StatusCodes.BAD_GATEWAY, "SPEECH_TO_TEXT_TRANSCRIPTION_FAILED", details);
    this.name = "SpeechToTextTranscriptionFailedError";
  }
}

export class SpeechToTextNoSpeechDetectedError extends AppError {
  constructor(details?: Record<string, unknown>) {
    super(
      "No speech detected in audio",
      StatusCodes.UNPROCESSABLE_ENTITY,
      "SPEECH_TO_TEXT_NO_SPEECH_DETECTED",
      details,
    );
    this.name = "SpeechToTextNoSpeechDetectedError";
  }
}

export class SpeechToTextOptimizationFailedError extends AppError {
  constructor(details?: Record<string, unknown>) {
    super("Failed to optimize transcript", StatusCodes.BAD_GATEWAY, "SPEECH_TO_TEXT_OPTIMIZATION_FAILED", details);
    this.name = "SpeechToTextOptimizationFailedError";
  }
}

export class VoiceTranscriptionPlanRequiredError extends AppError {
  constructor() {
    super(
      "Voice transcription is not available on the free plan",
      StatusCodes.FORBIDDEN,
      "VOICE_TRANSCRIPTION_PLAN_REQUIRED",
    );
    this.name = "VoiceTranscriptionPlanRequiredError";
  }
}

export class VoiceTranscriptionQuotaExceededError extends AppError {
  constructor(details: Record<string, unknown>) {
    super(
      "Voice transcription quota exceeded",
      StatusCodes.PAYMENT_REQUIRED,
      "VOICE_TRANSCRIPTION_QUOTA_EXCEEDED",
      details,
    );
    this.name = "VoiceTranscriptionQuotaExceededError";
  }
}

export class StoreConflictError extends AppError {
  constructor(key: string) {
    super("Concurrent update conflict, please retry", StatusCodes.CONFLICT, "STORE_CONFLICT", { key });
    this.name = "StoreConflictError";
  }
}

export class PushDeliveryFailedError extends AppError {
  constructor(providerStatus: number) {
    super("The push service did not accept the notification", StatusCodes.BAD_GATEWAY, "PUSH_DELIVERY_FAILED", {
      providerStatus,
    });
    this.name = "PushDeliveryFailedError";
  }
}
