/**
 * AI Gateway Client Provider - Fixed Version
 * Working implementation with proper TypeScript support
 */

import * as React from 'react';
import { createContext, useContext, useEffect, useState, ReactNode } from 'react';

// Connection states
export enum ConnectionState {
  DISCONNECTED = 'disconnected',
  CONNECTING = 'connecting', 
  CONNECTED = 'connected',
  RECONNECTING = 'reconnecting',
  FAILED = 'failed',
  TIMEOUT = 'timeout'
}

// Types
export interface ChatCompletionRequest {
  model: string;
  messages: Array<{ role: string; content: string }>;
  temperature?: number;
  max_tokens?: number;
}

export interface ChatCompletionResponse {
  choices: Array<{
    message: { content: string };
    finish_reason?: string;
  }>;
}

export interface HealthStatus {
  status: 'healthy' | 'unhealthy' | 'degraded';
  timestamp: string;
  version: string;
  service?: string;
  uptime?: number;
  services?: any[];
}

export interface Model {
  id: string;
  provider?: string;
  owned_by?: string;
}

// Context interface
interface AIGatewayClientContextType {
  isConnected: boolean;
  isInitialized: boolean;
  connectionState: ConnectionState;
  isLoading: boolean;
  error: string | null;
  
  // Methods
  sendChatCompletion: (request: ChatCompletionRequest) => Promise<ChatCompletionResponse>;
  getHealth: () => Promise<HealthStatus>;
  clearError: () => void;

  healthStatus: HealthStatus | null;
  lastHealthCheck: Date | null;
  models: Model[];
  isLoadingModels: boolean;
  connect: () => Promise<void>;
  disconnect: () => void;
  refreshHealth: () => Promise<void>;
  refreshModels: () => Promise<void>;
}

// Create context
const AIGatewayClientContext = createContext<AIGatewayClientContextType | null>(null);

// Default config - health check is proxied through Next.js API route to avoid
// mixed-content errors when the dashboard is served over HTTPS.
const DEFAULT_CONFIG = {
  healthEndpoint: '/api/ai-gateway/health',
  url: process.env.NEXT_PUBLIC_AI_GATEWAY_URL || '',
  apiKey: 'ai-gateway-api-key-2024',
  timeout: 30000,
  maxRetries: 3
};

// Provider component
export function AIGatewayClientProvider({ 
  children, 
  config = DEFAULT_CONFIG 
}: { 
  children: ReactNode;
  config?: typeof DEFAULT_CONFIG;
}) {
  const [isConnected, setIsConnected] = useState(false);
  const [isInitialized, setIsInitialized] = useState(false);
  const [connectionState, setConnectionState] = useState<ConnectionState>(ConnectionState.DISCONNECTED);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [healthStatus, setHealthStatus] = useState<HealthStatus | null>(null);
  const [lastHealthCheck, setLastHealthCheck] = useState<Date | null>(null);
  const [models, setModels] = useState<Model[]>([]);
  const [isLoadingModels, setIsLoadingModels] = useState(false);

  // Initialize connection
  useEffect(() => {
    const initializeClient = async () => {
      try {
        setConnectionState(ConnectionState.CONNECTING);

        // Use server-side proxy to avoid mixed-content errors on HTTPS
        const response = await fetch(config.healthEndpoint || '/api/ai-gateway/health');

        if (response.ok) {
          setIsConnected(true);
          setConnectionState(ConnectionState.CONNECTED);
          setIsInitialized(true);
          console.log('✅ AI Gateway Client initialized successfully');
        } else {
          throw new Error(`Health check failed: ${response.status}`);
        }
      } catch (err) {
        console.warn('⚠️ AI Gateway health check failed, but client is available:', err);
        setIsConnected(false);
        setConnectionState(ConnectionState.FAILED);
        setError(err instanceof Error ? err.message : 'Connection failed');
        setIsInitialized(true); // Still mark as initialized for fallback functionality
      }
    };

    initializeClient();
  }, [config.healthEndpoint, config.url]);

  // Send chat completion (proxied through Next.js API to avoid mixed-content)
  const sendChatCompletion = async (request: ChatCompletionRequest): Promise<ChatCompletionResponse> => {
    setIsLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/ai-gateway/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ...request,
          serviceId: 'ecosystem-dashboard',
        })
      });

      if (!response.ok) {
        throw new Error(`Request failed: ${response.status}`);
      }

      const data = await response.json();
      return data;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Request failed';
      setError(errorMessage);
      throw new Error(errorMessage);
    } finally {
      setIsLoading(false);
    }
  };

  // Get health status (proxied through Next.js API)
  const getHealth = async (): Promise<HealthStatus> => {
    const response = await fetch(config.healthEndpoint || '/api/ai-gateway/health');

    if (!response.ok) {
      throw new Error(`Health check failed: ${response.status}`);
    }

    const data = await response.json();
    return {
      status: data.status === 'healthy' ? 'healthy' : 'unhealthy',
      timestamp: data.timestamp,
      version: data.upstream?.version || 'unknown',
      service: data.upstream?.service ?? data.service,
      uptime: data.upstream?.uptime ?? data.uptime,
      services: data.upstream?.services ?? data.services
    };
  };

  const refreshHealth = async (): Promise<void> => {
    try {
      const health = await getHealth();
      setHealthStatus(health);
      setIsConnected(health.status === 'healthy');
      setConnectionState(health.status === 'healthy' ? ConnectionState.CONNECTED : ConnectionState.FAILED);
      setError(null);
    } catch (err) {
      setHealthStatus(null);
      setIsConnected(false);
      setConnectionState(ConnectionState.FAILED);
      setError(err instanceof Error ? err.message : 'Health check failed');
    } finally {
      setLastHealthCheck(new Date());
    }
  };

  const refreshModels = async (): Promise<void> => {
    setIsLoadingModels(true);
    try {
      const response = await fetch('/api/ai-gateway/status');
      if (!response.ok) {
        throw new Error(`Status request failed: ${response.status}`);
      }
      const data = await response.json();
      setModels(Array.isArray(data.models) ? data.models : []);
    } catch (err) {
      setModels([]);
    } finally {
      setIsLoadingModels(false);
    }
  };

  const connect = async (): Promise<void> => {
    setConnectionState(ConnectionState.CONNECTING);
    await refreshHealth();
  };

  const disconnect = () => {
    setIsConnected(false);
    setConnectionState(ConnectionState.DISCONNECTED);
  };

  // Clear error
  const clearError = () => {
    setError(null);
  };

  const contextValue: AIGatewayClientContextType = {
    isConnected,
    isInitialized,
    connectionState,
    isLoading,
    error,
    
    sendChatCompletion,
    getHealth,
    clearError,
    healthStatus,
    lastHealthCheck,
    models,
    isLoadingModels,
    connect,
    disconnect,
    refreshHealth,
    refreshModels
  };

  return (
    <AIGatewayClientContext.Provider value={contextValue}>
      {children}
    </AIGatewayClientContext.Provider>
  );
}

// Hook to use the context
export function useAIGatewayClient(): AIGatewayClientContextType {
  const context = useContext(AIGatewayClientContext);
  if (!context) {
    throw new Error('useAIGatewayClient must be used within AIGatewayClientProvider');
  }
  return context;
}

export default AIGatewayClientProvider;
