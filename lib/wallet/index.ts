/**
 * Wallet module exports
 */

// Wallet session coordinator (event race prevention)
export {
  WalletSessionCoordinator,
  getWalletSessionCoordinator,
  resetWalletSessionCoordinator,
} from "./wallet-session-coordinator";
export type {
  WalletSessionEvent,
  WalletSessionState,
  WalletSessionListener,
  WalletEventType,
} from "./wallet-session-coordinator";

// Provider types and registry
export { getProviderRegistry, resetProviderRegistry } from "./provider-registry";
export type {
  WalletProviderId,
  WalletProviderName,
  WalletProvider,
  WalletProviderInfo,
  ProviderConnectionState,
  ProviderConnectRequest,
  ProviderConnectResult,
  ProviderChangeEvent,
  ProviderChangeListener,
  WalletProviderRegistry,
} from "./provider-types";

// Provider adapter (capability isolation)
export {
  discoverFreighterProvider,
  validateProviderSnapshot,
  callProviderMethod,
  deepFreezeSnapshot,
} from "./provider-adapter";
export type { ProviderCapabilitySnapshot, ProviderValidationResult } from "./provider-adapter";

// Freighter provider
export { FreighterProvider } from "./providers/freighter-provider";

// Network compatibility
export {
  getExpectedNetworkConfig,
  detectNetworkCompatibility,
  createCompatibilityCheckResult,
  validateNetworkCompatibility,
  isSigningAllowed,
} from "./network-compatibility";
export type {
  ExpectedNetworkConfig,
  NetworkCompatibility,
  NetworkCompatibilityCheckResult,
  WalletNetworkContext,
  WalletNetworkDetectionResult,
} from "./types";

// Sign message
export { signWithFreighter } from "./sign-message";

// Freighter sign (legacy)
export { connectFreighterWallet, signFreighterMessage } from "./freighter-sign";

// Network types
export type {
  WalletNetworkContext,
  WalletNetworkDetectionResult,
  NetworkCompatibility,
  NetworkCompatibilityCheckResult,
  WalletAccountChangeEvent,
  WalletNetworkChangeEvent,
} from "./types";
