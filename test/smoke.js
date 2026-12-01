"use strict";

// Smoke checks against a stubbed axios adapter: no network, no retry waits (maxRetries: 0).
const assert = require('node:assert/strict');
const axios = require('axios');
const JiraClient = require('..');
const { JiraApiError } = JiraClient;

// An adapter that answers with `reply(config)` and settles like axios does: an error status rejects
function stub(reply) {
    const calls = [];
    const adapter = async (config) => {
        calls.push(config);
        const { status = 200, data = null } = await reply(config, calls.length);
        const response = { config, status, statusText: String(status), headers: {}, data, request: {} };
        if (!config.validateStatus(status)) {
            throw new axios.AxiosError(`Request failed with status code ${status}`,
                status < 500 ? 'ERR_BAD_REQUEST' : 'ERR_BAD_RESPONSE', config, response.request, response);
        }
        return response;
    };
    return { calls, request: axios.create({ adapter }) };
}

const echoAuth = (config) => ({ data: { auth: config.headers.Authorization } });

function client(config, reply) {
    const { calls, request } = stub(reply);
    return { calls, jira: new JiraClient({ host: 'example.atlassian.net', maxRetries: 0, request, ...config }) };
}

const get = (jira, path) => ({ uri: jira.buildURL(path), method: 'GET', qs: { jql: 'project = X', fields: ['a', 'b'] } });

const checks = [];
const check = (name, fn) => checks.push({ name, fn });

check('jwt: Authorization is JWT <token>', async () => {
    const { jira } = client({ jwt: { iss: 'app', secret: 'secret' } }, echoAuth);
    const { auth } = await jira.makeRequest(get(jira, '/search'));
    assert.match(auth, /^JWT \S+$/);
});

check('bearer: token read per request', async () => {
    let n = 0;
    const getToken = async () => `tok-${++n}`;
    const { jira } = client({ bearer: { getToken } }, echoAuth);
    assert.equal((await jira.makeRequest(get(jira, '/myself'))).auth, 'Bearer tok-1');
    assert.equal((await jira.makeRequest(get(jira, '/myself'))).auth, 'Bearer tok-2');
});

check('bearer: missing getToken throws at construction', async () => {
    assert.throws(() => new JiraClient({ host: 'example.atlassian.net', bearer: {} }), /bearer\.getToken/);
});

check('bearer: empty token rejects without sending', async () => {
    const { jira, calls } = client({ bearer: { getToken: async () => '' } }, echoAuth);
    await assert.rejects(jira.makeRequest(get(jira, '/myself')), /returned no token/);
    assert.equal(calls.length, 0);
});

check('bearer: getToken failure surfaces unchanged', async () => {
    const failure = new Error('provider down');
    const { jira } = client({ bearer: { getToken: async () => { throw failure; } } }, echoAuth);
    await assert.rejects(jira.makeRequest(get(jira, '/myself')), (err) => err === failure);
});

check('bearer: 401 rejects once, no second request', async () => {
    let tokens = 0;
    const getToken = async () => `tok-${++tokens}`;
    const { jira, calls } = client({ bearer: { getToken } }, () => ({ status: 401, data: { message: 'Unauthorized' } }));
    await assert.rejects(jira.makeRequest(get(jira, '/myself')), (err) => err instanceof JiraApiError && err.statusCode === 401);
    assert.equal(calls.length, 1);
    assert.equal(tokens, 1);
});

const notFound = { status: 404, data: { errorMessages: ['Issue does not exist'], errors: {} } };

function assertNotFound(err, jira) {
    assert.ok(err instanceof JiraApiError, 'is a JiraApiError');
    assert.ok(err instanceof Error, 'is an Error');
    assert.equal(err.statusCode, 404);
    assert.equal(err.code, undefined);
    assert.deepEqual(err.body, notFound.data);
    assert.equal(err.result, err.body);
    assert.equal(err.method, 'GET');
    assert.equal(err.url, jira.buildURL('/issue/X-1'));
    assert.match(err.message, /404: Issue does not exist/);
    for (const key of ['config', 'headers', 'request', 'response']) {
        assert.equal(key in err, false, `no ${key} on the error`);
    }
    const json = JSON.stringify(err);
    assert.ok(!json.includes('Authorization'), 'no Authorization in JSON');
    assert.ok(!json.includes('secret-token'), 'no token in JSON');
    assert.ok(json.includes('Issue does not exist'), 'body in JSON');
}

check('404: promise mode rejects with JiraApiError', async () => {
    const { jira } = client({ bearer: { getToken: () => 'secret-token' } }, () => notFound);
    const err = await jira.makeRequest({ uri: jira.buildURL('/issue/X-1'), method: 'GET' }).catch((e) => e);
    assertNotFound(err, jira);
});

check('404: callback mode gets the same JiraApiError', async () => {
    const { jira } = client({ bearer: { getToken: () => 'secret-token' } }, () => notFound);
    const [err, data] = await new Promise((resolve) => {
        jira.makeRequest({ uri: jira.buildURL('/issue/X-1'), method: 'GET' }, (e, d) => resolve([e, d]));
    });
    assert.equal(data, null);
    assertNotFound(err, jira);
});

check('network error: code set, statusCode undefined', async () => {
    const request = axios.create({
        adapter: async (config) => { throw new axios.AxiosError('socket hang up', 'ECONNRESET', config, {}); }
    });
    const jira = new JiraClient({ host: 'example.atlassian.net', maxRetries: 0, request, bearer: { getToken: () => 'secret-token' } });
    const err = await jira.makeRequest({ uri: jira.buildURL('/myself'), method: 'GET' }).catch((e) => e);
    assert.ok(err instanceof JiraApiError);
    assert.equal(err.code, 'ECONNRESET');
    assert.equal(err.statusCode, undefined);
    assert.equal(err.body, undefined);
    assert.ok(!JSON.stringify(err).includes('secret-token'));
});

check('url building: api.atlassian.com/ex/jira/{cloudId}', async () => {
    const cloudId = '11111111-2222-3333-4444-555555555555';
    const base = `https://api.atlassian.com/ex/jira/${cloudId}/rest`;
    const jira = new JiraClient({
        host: 'api.atlassian.com', protocol: 'https', path_prefix: `/ex/jira/${cloudId}/`,
        bearer: { getToken: () => 't' }
    });
    assert.equal(jira.buildURL('/issue/X-1'), `${base}/api/2/issue/X-1`);
    assert.equal(jira.buildURL('/issue/X-1', 3), `${base}/api/3/issue/X-1`);
    assert.equal(jira.buildAgileURL('/board/1'), `${base}/agile/1.0/board/1`);
    assert.equal(jira.buildAuthURL('/session'), `${base}/auth/1/session`);
    assert.equal(jira.buildWebhookURL('/webhook'), `${base}/webhooks/1.0/webhook`);
    assert.equal(jira.buildAbstractURL('devinfo/0.10/bulk'), `${base}/devinfo/0.10/bulk`);
});

(async () => {
    let failed = 0;
    for (const { name, fn } of checks) {
        try {
            await fn();
            console.log(`ok - ${name}`);
        } catch (err) {
            failed++;
            console.log(`not ok - ${name}\n  ${err && err.stack || err}`);
        }
    }
    console.log(`${checks.length - failed}/${checks.length} passed`);
    process.exit(failed ? 1 : 0); // the rate limiter's refill timer would keep the process alive
})();
