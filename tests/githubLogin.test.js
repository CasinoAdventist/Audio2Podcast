const {validateLogin} = require('../src/services/githubLogin');

describe('validateLogin', () => {
    const token = 'github_pat_' + 'A1b2C3d4E5f6G7h8I9j0';

    test('accepts a normal username and token', () => {
        expect(validateLogin('CasinoAdventist', token)).toBeNull();
    });

    test('asks for both fields', () => {
        expect(validateLogin('', token)).toMatch(/both/);
        expect(validateLogin('someone', '  ')).toMatch(/both/);
        expect(validateLogin(undefined, undefined)).toMatch(/both/);
    });

    test('rejects an email address as username', () => {
        expect(validateLogin('me@example.com', token)).toMatch(/not your email/);
    });

    test('rejects a password-like value as token', () => {
        expect(validateLogin('someone', 'my password 123')).toMatch(/access token/);
        expect(validateLogin('someone', 'short')).toMatch(/access token/);
    });

    test('rejects values that could inject extra lines', () => {
        expect(validateLogin('some\none', token)).toMatch(/username/);
        expect(validateLogin('someone', token + '\nhost=evil.com')).toMatch(/access token/);
    });
});
