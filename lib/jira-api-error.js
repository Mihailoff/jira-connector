"use strict";

/**
 * A failed Jira API request: an HTTP error status, or no response at all (network error, timeout).
 *
 * Carries no request headers, so it is safe to log.
 *
 * @property {number} [statusCode] The HTTP status. Undefined when no response arrived.
 * @property {string} [code] The network error code (ECONNRESET, ETIMEDOUT, ...) when no response arrived.
 * @property {any} [result] The parsed response body. Also readable as `body`.
 * @property {string} [method] The request method.
 * @property {string} [url] The request URL; query parameters passed as `qs` are not part of it.
 */
class JiraApiError extends Error {
    constructor({ message, statusCode, code, result, method, url }) {
        super(message);
        this.name = 'JiraApiError';
        this.statusCode = statusCode;
        this.code = code;
        this.result = result;
        this.method = method;
        this.url = url;
    }

    get body() {
        return this.result;
    }

    toJSON() {
        return {
            name: this.name,
            message: this.message,
            statusCode: this.statusCode,
            code: this.code,
            result: this.result,
            method: this.method,
            url: this.url
        };
    }

    /**
     * @param {any} error An axios error, or anything else thrown while making the request
     * @param {{ method?: string, url?: string }} request
     * @returns {any} A JiraApiError for an axios error; any other error unchanged
     */
    static from(error, { method, url }) {
        if (!error || !error.isAxiosError) {
            return error;
        }

        const response = error.response;
        return JiraApiError.fromResponse(response, { method, url }, response ? undefined : error.code, error.message);
    }

    static fromResponse(response, { method, url }, code, cause) {
        method = method ? String(method).toUpperCase() : undefined;
        const statusCode = response ? response.status : undefined;
        const result = response ? parseBody(response.data) : undefined;

        let message = `${method} ${url} failed`;
        if (statusCode !== undefined) {
            message += ` with status ${statusCode}`;
            const details = errorMessages(result);
            if (details) {
                message += `: ${details}`;
            }
        } else if (cause) {
            message += `: ${cause}`;
        }

        return new JiraApiError({ message, statusCode, code, result, method, url });
    }
}

function parseBody(data) {
    if (typeof data !== 'string') {
        return data;
    }
    try {
        return JSON.parse(data);
    } catch (e) {
        return data;
    }
}

// Jira's error body: { errorMessages: [...], errors: { field: message } }
function errorMessages(body) {
    if (!body || typeof body !== 'object') {
        return '';
    }
    const messages = Array.isArray(body.errorMessages) ? body.errorMessages.slice() : [];
    if (body.errors && typeof body.errors === 'object') {
        for (const [field, msg] of Object.entries(body.errors)) {
            messages.push(`${field}: ${msg}`);
        }
    }
    return messages.join('; ');
}

module.exports = JiraApiError;
