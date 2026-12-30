const {v4: uuid} = require('uuid');
const {toRfc822, seasonOf} = require('./dateUtil');

class Episode {
    /**
     * Creates a new episode.
     * @param {string} title - The title of the episode.
     * @param {string} description - The description of the episode.
     * @param {string} audioUrl - The URL of the audio file.
     * @param {number} size - The size of the audio file in bytes.
     * @param {number} duration - The length of the audio file in seconds.
     * @param {Date} [pubDate] - When the episode was recorded/published. Defaults to now.
     * @param {string} [mimeType] - The audio type, e.g. audio/mpeg or audio/x-m4a.
     */
    constructor(title, description, audioUrl, size, duration, pubDate = new Date(), mimeType = 'audio/mpeg') {
        this.title = title;
        this.itunes_title = title;
        this.description = description;
        this.enclosure = {url: audioUrl, type: mimeType, length: size};
        this.guid = uuid();
        this.itunes_duration = Number.parseInt(duration, 10);
        this.pubDate = pubDate;
    }

    /** Properties */
    title;
    description;
    guid;
    itunes_title;
    itunes_duration;
    itunes_explicit = false;
    enclosure;
    pubDate;
    a10_updated = new Date().toISOString();

    convertPubDateToString() {
        return toRfc822(this.pubDate);
    }

    /** The season is the year of the publish date (no episode numbers are used). */
    get season() {
        return seasonOf(this.pubDate);
    }

    /**
     * Converts the episode to an XML string.
     * @returns {string} The episode as an XML string.
     */

    appendToDom(dom) {
        const topItem = dom.window.document.querySelector('item');
        dom.window.document.querySelector('channel').insertBefore(this.toDom(dom), topItem);
    }

    toDom(dom) {
        const item = dom.window.document.createElement('item');
        const guid = dom.window.document.createElement('guid');
        guid.setAttribute('isPermaLink', 'false');
        guid.textContent = this.guid;
        item.appendChild(guid);
        const title = dom.window.document.createElement('title');
        title.textContent = this.title;
        item.appendChild(title);
        const itunes_title = dom.window.document.createElement('itunes:title');
        itunes_title.textContent = this.itunes_title;
        item.appendChild(itunes_title);
        const description = dom.window.document.createElement('description');
        if (this.description && this.description.includes('<')) {
            description.appendChild(dom.window.document.createCDATASection(this.description));
        } else {
            description.textContent = this.description || '';
        }
        item.appendChild(description);
        const pubDate = dom.window.document.createElement('pubDate');
        pubDate.textContent = this.convertPubDateToString();
        item.appendChild(pubDate);
        const a10_updated = dom.window.document.createElement('a10:updated');
        a10_updated.textContent = this.a10_updated;
        item.appendChild(a10_updated);
        const enclosure = dom.window.document.createElement('enclosure');
        enclosure.setAttribute('url', this.enclosure.url);
        enclosure.setAttribute('type', this.enclosure.type);
        enclosure.setAttribute('length', this.enclosure.length);
        item.appendChild(enclosure);
        const itunes_duration = dom.window.document.createElement('itunes:duration');
        itunes_duration.textContent = this.itunes_duration;
        item.appendChild(itunes_duration);
        const itunes_explicit = dom.window.document.createElement('itunes:explicit');
        itunes_explicit.textContent = this.itunes_explicit;
        item.appendChild(itunes_explicit);
        const itunes_season = dom.window.document.createElement('itunes:season');
        itunes_season.textContent = this.season;
        item.appendChild(itunes_season);
        return item;
    }
}

module.exports = {Episode};
