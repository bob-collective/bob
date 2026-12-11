export { OkxWalletAdapter } from './adapters/okx-wallet';
export { ReownWalletAdapter } from './adapters/reown';
export { ExecuteQuoteResult, GatewayApiClient as GatewaySDK } from './client';
export { ApiError, isApiError } from './error/api-error';
export {
    AnyGatewayError,
    DetailsFor,
    GatewayError,
    GatewayErrorCode,
    GatewayErrorDetailsMap,
    isGatewayError,
    type ExceededLimitDetails,
    type InsufficientAmountDetails,
    type QuoteAmountTooLowDetails,
    type InsufficientSwapAmountDetails,
    type NoRouteDetails,
    type SimulationFailedDetails,
    type UnableToCoverFeesDetails,
} from './error/gateway-error';
export * from './generated-client';
export {
    BitcoinBroadcastError,
    BitcoinSigner,
    ExecuteQuoteError,
    ExecuteQuoteErrorOptions,
    ExecuteQuoteStep,
    ExecuteQuoteStepType,
    ExecuteQuoteTxStatus,
    GatewayQuoteParams,
    GetQuoteParams,
} from './types';
export {
    applyGasBuffer,
    completeSenderInputs,
    type CompleteSenderInputsOptions,
    formatBtc,
    getChainConfig,
    getInnerQuote,
    parseBtc,
    ScureBitcoinSigner,
    supportedChainsMapping,
    type InnerQuote,
} from './utils';
