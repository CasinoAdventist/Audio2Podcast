jest.mock('simple-git');
jest.mock('../src/config', () => ({get: jest.fn(() => ({github: {username: '', token: ''}}))}));
const config = require('../src/config');
const simpleGit = require('simple-git');

describe('githubService.fetchLatestChanges', () => {
    let mockGit;

    beforeEach(() => {
        mockGit = {
            checkout: jest.fn().mockResolvedValue(),
            reset: jest.fn().mockResolvedValue(),
            pull: jest.fn().mockResolvedValue({ summary: { changes: 0 } }),
        };
        mockGit.env = jest.fn().mockReturnValue(mockGit);
        simpleGit.mockReturnValue(mockGit);
    });

    afterEach(() => jest.clearAllMocks());

    test('checks out master, resets hard, and pulls', async () => {
        const { fetchLatestChanges } = require('../src/services/githubService');
        const result = await fetchLatestChanges('/repo');

        expect(simpleGit).toHaveBeenCalledWith('/repo');
        expect(mockGit.checkout).toHaveBeenCalledWith('main');
        expect(mockGit.reset).toHaveBeenCalledWith('hard');
        expect(mockGit.pull).toHaveBeenCalled();
        expect(result).toEqual({ summary: { changes: 0 } });
    });

    test('throws with "Error fetching changes" on git error', async () => {
        mockGit.pull.mockRejectedValue(new Error('Network unreachable'));
        const { fetchLatestChanges } = require('../src/services/githubService');
        await expect(fetchLatestChanges('/repo')).rejects.toThrow('Error fetching changes: Network unreachable');
    });
});

describe('githubService.commitChanges', () => {
    let mockGit;

    beforeEach(() => {
        mockGit = {
            add: jest.fn().mockResolvedValue(),
            commit: jest.fn().mockResolvedValue({ commit: 'abc123' }),
        };
        mockGit.env = jest.fn().mockReturnValue(mockGit);
        simpleGit.mockReturnValue(mockGit);
    });

    afterEach(() => jest.clearAllMocks());

    test('stages all files and commits with the given message', async () => {
        const { commitChanges } = require('../src/services/githubService');
        const result = await commitChanges('/repo', 'Add sermon');

        expect(mockGit.add).toHaveBeenCalledWith('.');
        expect(mockGit.commit).toHaveBeenCalledWith('Add sermon');
        expect(result).toEqual({ commit: 'abc123' });
    });

    test('throws with "Error committing changes" on git error', async () => {
        mockGit.commit.mockRejectedValue(new Error('Nothing to commit'));
        const { commitChanges } = require('../src/services/githubService');
        await expect(commitChanges('/repo', 'msg')).rejects.toThrow('Error committing changes: Nothing to commit');
    });
});

describe('githubService.pushChanges', () => {
    let mockGit;

    beforeEach(() => {
        mockGit = {
            push: jest.fn().mockResolvedValue({ pushed: [] }),
        };
        mockGit.env = jest.fn().mockReturnValue(mockGit);
        simpleGit.mockReturnValue(mockGit);
    });

    afterEach(() => jest.clearAllMocks());

    test('calls git.push and returns result', async () => {
        const { pushChanges } = require('../src/services/githubService');
        const result = await pushChanges('/repo');

        expect(simpleGit).toHaveBeenCalledWith('/repo');
        expect(mockGit.push).toHaveBeenCalled();
        expect(result).toEqual({ pushed: [] });
    });

    test('throws with "Error pushing changes" on git error', async () => {
        mockGit.push.mockRejectedValue(new Error('Authentication failed'));
        const { pushChanges } = require('../src/services/githubService');
        await expect(pushChanges('/repo')).rejects.toThrow('Error pushing changes: Authentication failed');
    });
});

describe('githubService.checkPushAccess', () => {
    test('reports a missing folder without calling git', async () => {
        const { checkPushAccess } = require('../src/services/githubService');
        const result = await checkPushAccess('/definitely/not/a/real/folder');
        expect(result).toEqual({ ok: false, reason: 'missing-folder' });
    });
});


describe('githubService.gitFor', () => {
    afterEach(() => jest.clearAllMocks());

    test('hands the saved token to git through the environment only', () => {
        const mockGit = {};
        mockGit.env = jest.fn().mockReturnValue(mockGit);
        simpleGit.mockReturnValue(mockGit);
        config.get.mockReturnValueOnce({github: {username: 'someone', token: 'github_pat_abcdefghijklmnop'}});

        require('../src/services/githubService').gitFor('/feed');

        const env = mockGit.env.mock.calls[0][0];
        expect(simpleGit).toHaveBeenCalledWith('/feed');
        expect(env.A2P_GIT_USER).toBe('someone');
        expect(env.A2P_GIT_TOKEN).toBe('github_pat_abcdefghijklmnop');
        expect(env.GIT_CONFIG_VALUE_1).not.toContain('github_pat_');
        expect(env.GIT_TERMINAL_PROMPT).toBe('0');
    });

    test('adds nothing extra when no token is saved', () => {
        const mockGit = {};
        mockGit.env = jest.fn().mockReturnValue(mockGit);
        simpleGit.mockReturnValue(mockGit);

        require('../src/services/githubService').gitFor('/feed');

        expect(mockGit.env.mock.calls[0][0].A2P_GIT_TOKEN).toBeUndefined();
    });
});
