/** A failed Jira API request: an HTTP error status, or no response at all. Carries no request headers. */
export class JiraApiError extends Error {
  name: 'JiraApiError';
  /** The HTTP status; undefined when no response arrived. */
  statusCode?: number;
  /** The network error code (ECONNRESET, ETIMEDOUT, ...) when no response arrived. */
  code?: string;
  /** The parsed response body. */
  result?: any;
  /** Alias of `result`. */
  readonly body?: any;
  method?: string;
  /** The request URL; query parameters passed as `qs` are not part of it. */
  url?: string;
  toJSON(): {
    name: string;
    message: string;
    statusCode?: number;
    code?: string;
    result?: any;
    method?: string;
    url?: string;
  };
}
