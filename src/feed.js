/**
 * @fileoverview Feed component
 * @module feed
 */
const {writeFile} = require('./services/fileService');
const {Episode} = require('./episode');
const jsdom = require("jsdom");
const { JSDOM } = jsdom;
const pretty = require("pretty");
const {toLocalInput, seasonOf, configuredOffsetMinutes} = require('./dateUtil');

/**
 * Serialises the feed as tidy XML, restoring the <?xml ...?> declaration that JSDOM drops.
 */
function serializeFeed(dom) {
    const xml = pretty(dom.serialize());
    return xml.startsWith('<?xml') ? xml : '<?xml version="1.0" encoding="UTF-8"?>\n' + xml;
}

/**
 * Tidies a feed in memory: gives every episode an <itunes:season> (the year of its date)
 * and puts the episodes in newest-first order. Episodes with the same date keep their order.
 */
function normalizeFeed(dom) {
    const doc = dom.window.document;
    const channel = doc.querySelector('channel');
    if (!channel) return;
    const offset = configuredOffsetMinutes();
    const items = Array.from(channel.children).filter(c => c.tagName.toLowerCase() === 'item');
    const keyed = items.map((item, index) => {
        const time = Date.parse(item.querySelector('pubDate')?.textContent?.trim() || '');
        if (!Number.isNaN(time)) {
            let el = item.getElementsByTagName('itunes:season')[0];
            if (!el) {
                el = doc.createElement('itunes:season');
                item.appendChild(el);
            }
            el.textContent = String(seasonOf(new Date(time), offset));
        }
        return {item, index, time: Number.isNaN(time) ? -Infinity : time};
    });
    const sorted = [...keyed].sort((a, b) => (b.time - a.time) || (a.index - b.index));
    if (sorted.every((entry, i) => entry === keyed[i]) || items.length === 0) return;
    const after = items[items.length - 1].nextSibling;
    items.forEach(item => item.remove());
    sorted.forEach(entry => channel.insertBefore(entry.item, after));
}

/**
 * Represents a feed of episodes.
 */
class Feed {
    /**
     * Loads a new feed.
     * @param {string} path - The path to the file containing the XML RSS feed.
     */
    constructor(path) {
        this.path = path;
    }

    static fromFile(path) {
        return new Feed(path);
    }

    /**
     * Adds a episode to the feed.
     * @param {Episode} episode - The episode to add.
     * @returns {Promise<void>}
     */
    async addEpisode(episode) {
        try {
            const feed = await JSDOM.fromFile(this.path);
            episode.appendToDom(feed);
            normalizeFeed(feed);
        await writeFile(this.path, serializeFeed(feed));
        } catch (error) {
            console.error(error);
        }
    }

    /**
     * Gives every episode a season (its year) and sorts the feed newest first, then saves it.
     * @returns {Promise<void>}
     */
    async normalize() {
        const feed = await JSDOM.fromFile(this.path);
        normalizeFeed(feed);
        await writeFile(this.path, serializeFeed(feed));
    }

    /**
     * Returns all episodes in the feed as plain objects.
     * @returns {Promise<Array<{guid, title, description, pubDate, enclosureUrl, duration}>>}
     */
    async getEpisodes() {
        const feed = await JSDOM.fromFile(this.path);
        const items = feed.window.document.querySelectorAll('item');
        const episodes = [];
        items.forEach(item => {
            const guid = item.querySelector('guid')?.textContent?.trim() || '';
            const title = item.querySelector('title')?.textContent?.trim() || '';
            const descEl = item.querySelector('description');
            const description = descEl?.textContent?.trim() || '';
            const pubDate = item.querySelector('pubDate')?.textContent?.trim() || '';
            const enclosure = item.querySelector('enclosure');
            const enclosureUrl = enclosure?.getAttribute('url') || '';
            const durationEls = item.getElementsByTagName('itunes:duration');
            const duration = durationEls.length > 0 ? durationEls[0].textContent.trim() : '';
            const parsed = Date.parse(pubDate);
            const pubDateLocal = Number.isNaN(parsed) ? '' : toLocalInput(new Date(parsed));
            episodes.push({ guid, title, description, pubDate, pubDateLocal, enclosureUrl, duration });
        });
        return episodes;
    }

    /**
     * Updates an existing episode's title, description, and/or pubDate by GUID.
     * @param {string} guid - The GUID of the episode to update.
     * @param {{ title?: string, description?: string, pubDate?: string }} fields - Fields to update.
     * @returns {Promise<void>}
     */
    async updateEpisode(guid, { title, description, pubDate } = {}) {
        const feed = await JSDOM.fromFile(this.path);
        const items = feed.window.document.querySelectorAll('item');
        let found = false;
        items.forEach(item => {
            const itemGuid = item.querySelector('guid')?.textContent?.trim() || '';
            if (itemGuid !== guid) return;
            found = true;
            if (title !== undefined) {
                const titleEl = item.querySelector('title');
                if (titleEl) titleEl.textContent = title;
                const itunesTitleEls = item.getElementsByTagName('itunes:title');
                if (itunesTitleEls.length > 0) itunesTitleEls[0].textContent = title;
            }
            if (description !== undefined) {
                const descEl = item.querySelector('description');
                if (descEl) {
                    while (descEl.firstChild) descEl.removeChild(descEl.firstChild);
                    if (description.includes('<')) {
                        descEl.appendChild(feed.window.document.createCDATASection(description));
                    } else {
                        descEl.textContent = description;
                    }
                }
            }
            if (pubDate !== undefined) {
                const pubDateEl = item.querySelector('pubDate');
                if (pubDateEl) pubDateEl.textContent = pubDate;
            }
        });
        if (!found) {
            throw new Error(`Episode with GUID ${guid} not found.`);
        }
        normalizeFeed(feed);
        await writeFile(this.path, serializeFeed(feed));
    }

    /**
     * Removes an episode from the feed by GUID. The audio file on Google Drive is not touched.
     * @param {string} guid - The GUID of the episode to remove.
     * @returns {Promise<void>}
     */
    async deleteEpisode(guid) {
        const feed = await JSDOM.fromFile(this.path);
        const items = Array.from(feed.window.document.querySelectorAll('item'));
        const target = items.find(item => (item.querySelector('guid')?.textContent?.trim() || '') === guid);
        if (!target) {
            throw new Error(`Episode with GUID ${guid} not found.`);
        }
        target.remove();
        normalizeFeed(feed);
        await writeFile(this.path, serializeFeed(feed));
    }
}

module.exports = {Feed};