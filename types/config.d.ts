export interface Config {
  host: string;
  port?: number;

  timeout?: number;

  protocol?: string;
  path_prefix?: string;
  strictSSL?: boolean;
  version?: number | string;
  basic_auth?: {
    email?: string;
    api_token?: string;
    username?: string;
    password?: string;
    base64?: string;
  };
  oauth?: {
    consumer_key: string;
    private_key: string;
    token: string;
    token_secret: string;
  };
  jwt?: {
    iss: string;
    secret: string;
    expiry_time_seconds?: number;
    realm?: string;
  };
  /** OAuth 2.0 bearer auth. `getToken` is called before every request, at send time. */
  bearer?: {
    getToken: () => string | Promise<string>;
  };
  cookie_jar?: any;
  promise?: PromiseLike<any>;
  request?: any;
  rejectUnauthorized?: any;
  /** Retries for network errors, 429 and 5xx responses (default 4). 0 disables retries. */
  maxRetries?: number;
}
