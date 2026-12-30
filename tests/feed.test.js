const fs = require('fs');
const path = require('path');
const os = require('os');
const { Feed } = require('../src/feed');

const FIXTURE_PATH = path.join(__dirname, 'fixtures', 'feed.xml');

function makeTempFeed() {
    const tmpPath = path.join(os.tmpdir(), `test-feed-${Date.now()}.xml`);
    fs.copyFileSync(FIXTURE_PATH, tmpPath);
    return tmpPath;
}

afterEach(() => {
    // Temp files are cleaned up by OS eventually; no explicit cleanup needed.
});

describe('Feed.fromFile', () => {
    test('creates a Feed instance with the given path', () => {
        const feed = Feed.fromFile('/some/path.xml');
        expect(feed).toBeInstanceOf(Feed);
        expect(feed.path).toBe('/some/path.xml');
    });
});

describe('Feed.getEpisodes', () => {
    test('returns all episodes from the feed', async () => {
        const tmpPath = makeTempFeed();
        const feed = Feed.fromFile(tmpPath);
        const episodes = await feed.getEpisodes();

        expect(episodes).toHaveLength(2);
        expect(episodes[0].guid).toBe('abc123-guid-1');
        expect(episodes[0].title).toBe('John Smith - The First Sermon');
        expect(episodes[0].description).toBe('First sermon description');
        expect(episodes[0].enclosureUrl).toBe('https://drive.google.com/uc?id=file1');
        expect(episodes[0].duration).toBe('3600');
    });

    test('includes CDATA description as text', async () => {
        const tmpPath = makeTempFeed();
        const feed = Feed.fromFile(tmpPath);
        const episodes = await feed.getEpisodes();

        expect(episodes[1].guid).toBe('def456-guid-2');
        expect(episodes[1].description).toContain('Second sermon');
    });

    test('returns empty array for feed with no items', async () => {
        const tmpPath = path.join(os.tmpdir(), `empty-feed-${Date.now()}.xml`);
        fs.writeFileSync(tmpPath, '<rss><channel><title>Empty</title></channel></rss>');
        const feed = Feed.fromFile(tmpPath);
        const episodes = await feed.getEpisodes();
        expect(episodes).toHaveLength(0);
    });
});

describe('Feed.updateEpisode', () => {
    test('updates title of an existing episode', async () => {
        const tmpPath = makeTempFeed();
        const feed = Feed.fromFile(tmpPath);

        await feed.updateEpisode('abc123-guid-1', { title: 'Updated Title' });

        const updated = Feed.fromFile(tmpPath);
        const episodes = await updated.getEpisodes();
        const ep = episodes.find(e => e.guid === 'abc123-guid-1');
        expect(ep.title).toBe('Updated Title');
    });

    test('updates description of an existing episode', async () => {
        const tmpPath = makeTempFeed();
        const feed = Feed.fromFile(tmpPath);

        await feed.updateEpisode('abc123-guid-1', { description: 'New description text' });

        const updated = Feed.fromFile(tmpPath);
        const episodes = await updated.getEpisodes();
        const ep = episodes.find(e => e.guid === 'abc123-guid-1');
        expect(ep.description).toBe('New description text');
    });

    test('updates both title and description', async () => {
        const tmpPath = makeTempFeed();
        const feed = Feed.fromFile(tmpPath);

        await feed.updateEpisode('def456-guid-2', { title: 'New Title', description: 'New Desc' });

        const updated = Feed.fromFile(tmpPath);
        const episodes = await updated.getEpisodes();
        const ep = episodes.find(e => e.guid === 'def456-guid-2');
        expect(ep.title).toBe('New Title');
        expect(ep.description).toBe('New Desc');
    });

    test('throws error for unknown GUID', async () => {
        const tmpPath = makeTempFeed();
        const feed = Feed.fromFile(tmpPath);
        await expect(feed.updateEpisode('nonexistent-guid', { title: 'X' }))
            .rejects.toThrow('not found');
    });

    test('updates pubDate of an existing episode', async () => {
        const tmpPath = makeTempFeed();
        const feed = Feed.fromFile(tmpPath);

        await feed.updateEpisode('abc123-guid-1', { pubDate: 'Mon, 6 Jan 2025 10:00:00 +1100' });

        const updated = Feed.fromFile(tmpPath);
        const episodes = await updated.getEpisodes();
        const ep = episodes.find(e => e.guid === 'abc123-guid-1');
        expect(ep.pubDate).toBe('Mon, 6 Jan 2025 10:00:00 +1100');
    });

    test('does not modify other episodes when updating one', async () => {
        const tmpPath = makeTempFeed();
        const feed = Feed.fromFile(tmpPath);

        await feed.updateEpisode('abc123-guid-1', { title: 'Changed' });

        const updated = Feed.fromFile(tmpPath);
        const episodes = await updated.getEpisodes();
        const untouched = episodes.find(e => e.guid === 'def456-guid-2');
        expect(untouched.title).toBe('Jane Doe - The Second Sermon');
    });
});

describe('Feed.addEpisode', () => {
    test('prepends new episode to the feed', async () => {
        const { Episode } = require('../src/episode');
        const tmpPath = makeTempFeed();
        const feed = Feed.fromFile(tmpPath);
        const ep = new Episode('New Speaker - New Sermon', 'New desc', 'https://drive.google.com/uc?id=new', 500, 1000);

        await feed.addEpisode(ep);

        const updated = Feed.fromFile(tmpPath);
        const episodes = await updated.getEpisodes();
        expect(episodes.length).toBe(3);
        expect(episodes[0].title).toBe('New Speaker - New Sermon');
    });
});

describe('Feed.deleteEpisode', () => {
    test('removes only the chosen episode', async () => {
        const tmpPath = makeTempFeed();
        const feed = Feed.fromFile(tmpPath);

        await feed.deleteEpisode('abc123-guid-1');

        const episodes = await Feed.fromFile(tmpPath).getEpisodes();
        expect(episodes.map(e => e.guid)).toEqual(['def456-guid-2']);
        expect(fs.readFileSync(tmpPath, 'utf8')).toContain('<title>Test Church Sermons</title>');
    });

    test('throws when the episode is not in the feed', async () => {
        const feed = Feed.fromFile(makeTempFeed());
        await expect(feed.deleteEpisode('nope')).rejects.toThrow(/not found/);
    });
});

describe('Feed ordering and seasons', () => {
    const {Episode} = require('../src/episode');
    const guids = async p => (await Feed.fromFile(p).getEpisodes()).map(e => e.guid);

    test('a new older episode is inserted in date order, newest first', async () => {
        const tmpPath = makeTempFeed();
        const feed = Feed.fromFile(tmpPath);
        const older = new Episode('Old', 'd', 'https://x', 1, 1, new Date('2020-05-01T00:00:00Z'));
        const newer = new Episode('New', 'd', 'https://x', 1, 1, new Date('2030-05-01T00:00:00Z'));
        const middle = new Episode('Mid', 'd', 'https://x', 1, 1, new Date('2025-01-01T12:00:00Z'));
        await feed.addEpisode(older);
        await feed.addEpisode(newer);
        await feed.addEpisode(middle);
        const dates = (await feed.getEpisodes()).map(e => Date.parse(e.pubDate));
        expect(dates).toEqual([...dates].sort((a, b) => b - a));
        expect((await feed.getEpisodes())[0].guid).toBe(newer.guid);
        expect((await feed.getEpisodes()).slice(-1)[0].guid).toBe(older.guid);
    });

    test('every episode gets a season equal to its year; no episode numbers', async () => {
        const tmpPath = makeTempFeed();
        await Feed.fromFile(tmpPath).normalize();
        const xml = fs.readFileSync(tmpPath, 'utf8');
        expect(xml).not.toContain('itunes:episode>');
        const seasons = [...xml.matchAll(/<itunes:season[^>]*>(\d+)<\/itunes:season>/g)].map(m => m[1]);
        expect(seasons.length).toBe(2);
        seasons.forEach(y => expect(Number(y)).toBeGreaterThan(2000));
    });

    test('changing a date re-sorts the feed and updates the season', async () => {
        const tmpPath = makeTempFeed();
        const feed = Feed.fromFile(tmpPath);
        await feed.updateEpisode('abc123-guid-1', { pubDate: 'Mon, 01 Jan 2001 10:00:00 +1000' });
        expect(await guids(tmpPath)).toEqual(['def456-guid-2', 'abc123-guid-1']);
        expect(fs.readFileSync(tmpPath, 'utf8')).toMatch(/<itunes:season[^>]*>2001<\/itunes:season>/);
    });

    test('getEpisodes exposes a date for the edit box without seconds', async () => {
        const tmpPath = makeTempFeed();
        const feed = Feed.fromFile(tmpPath);
        await feed.updateEpisode('abc123-guid-1', { pubDate: 'Wed, 30 Dec 2026 09:30:00 +1000' });
        const ep = (await feed.getEpisodes()).find(e => e.guid === 'abc123-guid-1');
        expect(ep.pubDateLocal).toBe('2026-12-30T09:30');
    });
});
