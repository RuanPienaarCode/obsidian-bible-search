# Bible Search

Read the Bible, search it, and keep your notes on it, in a pane inside your vault. It works
offline, it is free, and there is no account.

![John 3 with a verse open: highlight colours, a bookmark, and a note beside the text](https://raw.githubusercontent.com/RuanPienaarCode/obsidian-bible-search/main/images/read.png)

**Install:** Settings → Community plugins → Browse → "Bible Search" → Install → Enable.
Then press the book icon in the ribbon.

---

## What it does

| | |
| --- | --- |
| **Home** | Carry on where you stopped, see your latest notes, or pick a book. |
| **Read** | Chapter by chapter, with your choice of text size, width and colours. Tap a verse to highlight it, bookmark it, write a note, copy it or compare it with your other Bibles. |
| **Search** | Type a verse, a few words, or roughly what you remember. When no verse has every word, the nearest ones are shown. |
| **My notes** | Every note, highlight and bookmark in one list, by verse, word, book or colour. |
| **Map** | Where a chapter happened, with journeys, eras and empires. |
| **Explore** | The dictionary, prayers, church history, a timeline, translations compared, and study notes from your own vault. |

Your Bibles are saved in your vault as ordinary notes, one for each chapter, so you can link to
them. Desktop and mobile, Obsidian 1.4.0 and later. It follows your light or dark theme, and
works by keyboard alone.

![On a phone: Home, a search, and My notes](https://raw.githubusercontent.com/RuanPienaarCode/obsidian-bible-search/main/images/phone.png)

## Setup

The first time you open it, setup asks two things. Nothing is downloaded until you press
Download, and the size is on the button.

**Which translations?** The Berean Standard Bible and the King James Version are ticked, and
the World English Bible is there if you want it. Each is about 9 MB. All are public domain
(the KJV except in the UK).

**Which extras?** The dictionary, maps and prayers are ticked. You can start reading as soon as
the first Bible is ready, while the rest arrives. With the choices as they are, it is about
23 MB in all.

If the connection drops, setup says so, and **Try again** carries on from where it stopped. If you
close Obsidian, it carries on the next time you open it.

Already have a Bible page, or your own Bible notes? Both are under **Advanced** on the first
step.

### Extras

Add or remove each one where you use it (Explore, Map, Look up, or Compare for another Bible), or
in the settings. Removing one asks first, and never touches your highlights or the notes you made on
the page.

Removing a Bible keeps every chapter that is not exactly as it was downloaded, so anything you wrote
in one stays. For that, Bible Search remembers a fingerprint of each chapter as it is downloaded, in
`Bible/search-data/prints-<BIBLE>.json`. A Bible you downloaded with version 1.6.1 or older has no
fingerprints. Then chapters with a line, a link or a title of your own are still kept, but **words
you typed inside a verse go to the bin with the Bible**. The window says so before you choose.

| | | |
| --- | --- | --- |
| **Dictionary** | Look up the Hebrew and Greek words behind an English word. 14,197 entries. | 3.1 MB |
| **Maps** | The places in a chapter, journeys, tribes, eras and empires. | 1.7 MB |
| **Period maps** | Ten plates from an atlas of 1911, inside the map. | 5.7 MB |
| **Church history** | The branches of the church and how they separated, as a tree. | 0.2 MB |
| **On this day** | A church calendar with entries for 114 days of the year. | 0.1 MB |
| **Prayers** | 80 prayers, written into your vault as notes. | 0.1 MB |

![The map, opened at the birth of Jesus](https://raw.githubusercontent.com/RuanPienaarCode/obsidian-bible-search/main/images/map.png)

### From your own notes

Notes in `Topics/`, `FAQ/`, `Bible History/` and `Teaching/` join the page and appear under
Explore. Each shows only when it has something in it. Commentary works the same way if your
vault has it. After you change them, press **Refresh** in the settings.

## Updating

Updating the plugin does not change the Bible page by itself. When the page or an extra
is older than the plugin, a bar above the page says so, with one **Update** button. Nothing
is downloaded or made again until you press it. If the update fails, or you are offline, the
page you have keeps working.

What you have changed is kept, and you are told: a page file you edited, a prayer
you rewrote, a prayer you deleted. An extra whose file was changed is replaced only when you
ask for it in the settings, after a warning.

## Commands

- **Open Bible**: the same as the book icon in the ribbon
- **Set up or add Bibles and extras**
- **Refresh the Bible page**: after you change your own notes

These had other names before. The hotkeys you gave them still work.

## Syncing highlights and notes

Highlights, bookmarks and the notes you write on verses are kept in your vault as JSON
files, inside `Bible/search-data/`:

- `marks.json` holds everything.
- The `marks` folder holds one small file per device, with the changes made on that device.

A sync service may replace `marks.json` with the copy from another device. The files in the
`marks` folder put back what that would have lost, the next time you open Bible Search.

If you write a note on the same verse on two devices before they have synced, both are kept,
one under the other, with the line “— Also written on another device —” between them. The
same happens when you write one before `marks.json` has reached a new device. Tidy the text
or delete what you do not need, and that is what all devices show from then on.

[Obsidian Sync](https://help.obsidian.md/sync/settings) does not sync these files unless
**Sync all other types** is turned on, under **Settings → Sync → Selective sync**. Turn it
on on each device: the setting does not carry over.

Good to know:

- **Keep the `marks` folder**, including files from devices you no longer use. Their marks
  may be nowhere else.
- **Delete notes, highlights and bookmarks in Bible Search**, not in the files. Taken out
  of `marks.json` by hand, they can come back.
- **Let every device finish syncing, then update the plugin on all of them.** Older versions
  do not know the `marks` folder. While one is still in use:
  - On 1.2.0 or 1.3.0, editing a note before `marks.json` has caught up loses the text that
    device did not show, for good.
  - A note written on an older version can still be lost, for example when an old
    `marks.json` replaces the new one.
  - A mark removed on 1.2.0 can come back from a page that is open on another device.
- **Before going back to an older version**, open Bible Search once on this one. Otherwise
  the older version may not show your newest notes.
- **Old words can come back** below a note that has two parts. It happens when another device
  changed or deleted its part while you were still editing yours, also when nothing went
  wrong. Your own words are kept. Delete the extra text once, and it stays away.
- **If `marks.json` is missing**, wait for your sync service to bring it. Bible Search shows
  what the `marks` folder has, and does not make a new `marks.json` while that folder has a
  file from before or from another device. If it is lost for good, restore it from a backup.
  Without a backup, save a file with that name containing only `{}` and open Bible Search: it
  is filled from the `marks` folder. Marks from before that folder existed need the backup.
- **On a new device, let your vault finish syncing before you mark anything.** When neither
  `marks.json` nor the `marks` folder has arrived, your first mark makes a small new
  `marks.json`, which your sync service may take for the latest one.
- **A deleted note can come back** when an old `marks.json` that still has it arrives. Delete
  it again in this version, and it stays away.
- **Set the clock right on every device.** Of a note only `marks.json` has and one written
  before it arrived, the first is shown alone when its time is later.
- **Two devices set up from the same backup** may share a file in the `marks` folder. They are
  then not protected from each other: a sync can lose marks, as before this version.
- **If Bible Search says a note was not saved**, save it again before you close the page. In
  rare cases, with `marks.json` missing too, that note can later hide one written on the same
  verse on another device.
- **To start again with no marks**, delete both `marks.json` and the `marks` folder.

## Opening a passage from elsewhere

Two supported ways in. Both open the passage in the reader, and both read the reference
exactly as the search box does: `John 15:5`, `1 Cor 13:4-7`, `john 3 16`, `Ps 23`,
`Song of Solomon 2:4`. It opens in the translation the page is showing, at the first verse
named, with that verse's card open. A bare chapter opens at its top.

**A link**, in a note, a browser or another app:

```
obsidian://bible-search?ref=John%2015:5
```

Add `&vault=<name>` to choose the vault, as with any Obsidian link. With no `ref` it just
opens Bible Search. Anything that goes wrong is shown in a notice.

**Another plugin** in the same vault:

```js
const bs = app.plugins.plugins["bible-search"];
if (bs && bs.api && bs.api.openPassage) {
  try {
    if (await bs.api.openPassage("John 15:5")) return;   // the reader is on the passage
  } catch (e) {
    new Notice(e.message);   // set up, but this reference couldn't be opened
    return;
  }
}
// not installed, or not set up in this vault: fall back
```

| | |
| --- | --- |
| `api.version` | `1`. Moves only if `openPassage` changes in a way that breaks a caller. |
| `api.openPassage(ref)` | Returns a promise. `true` once the reader has opened at the reference. `false`, with nothing opened, when this vault has no Bible page yet: your cue to fall back. Rejects with an `Error` worded for the reader when the page is there but can't open the reference; the view stays open. A `ref` that isn't a non-empty string rejects with a `TypeError` before anything opens. |

Look the plugin up on each use rather than keeping `api`. After Bible Search is disabled
or reloaded, an `api` kept from before answers `false`. When the reader opens but has no
text to show there (a chapter the translation doesn't have, or a translation still
syncing), it says so itself, and `openPassage` has still done its job.

## Network

Two hosts, and only for something you started: setup, adding a Bible or an extra, an update,
or a refresh. Never on a schedule.

- `bible.helloao.org` — your chosen translations (Free Use Bible API)
- `raw.githubusercontent.com` — the file the page is made from, and the extras you
  choose

The page file is the Bible page's own HTML and JavaScript (`Bible/bible-search-template.html`).
Each plugin release names one version of it, and it is fetched again only when a plugin update
has moved to a newer one. One you have edited yourself is kept, never overwritten.

Every file fetched from `raw.githubusercontent.com` (the page file and each extra) is
checked against the SHA-256 recorded in the plugin release. A file that doesn't match
is refused and nothing is written.

If setup is interrupted (Obsidian closed mid-download), the remaining downloads resume
by themselves the next time Obsidian starts. Finished files are kept.

## Translations and licensing

**Offered:** KJV, BSB, WEB — all public domain (the KJV except in the UK, where Crown letters patent still control printing).

**Dictionary:** Strong's Hebrew and Greek dictionaries, public domain, with the digital
text from [Open Scriptures](https://github.com/openscriptures/strongs).

**Not offered:** ESV, NLT, AMP and other modern versions. These licence *passage*
quotation, not whole-Bible storage. If you hold the rights yourself, the
[note format](https://github.com/RuanPienaarCode/scripture-vault/blob/main/Bible/README.md)
shows how to add one: its chapters go in a folder of their own under `Bible/`.

**Maps:** places and how sure each one is from [OpenBible.info](https://www.openbible.info/geo/),
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The other sources are listed on the
map itself, under More.

> **Note:** the Bibles and notes in your vault may be under copyright. Check before you share
> the vault or the page. The public domain Bibles here are free to download for anyone.

## Support

Free, and staying that way. If you would like to say thanks:
[PayPal](https://www.paypal.com/paypalme/ruanpienaar86)

## Links

- [Latest release](https://github.com/RuanPienaarCode/obsidian-bible-search/releases/latest) — manual install
- [scripture-vault](https://github.com/RuanPienaarCode/scripture-vault) — the full starter vault
- [bible.helloao.org](https://bible.helloao.org) — Bible text source

**Code.** [AGPL-3.0](LICENSE) — use it, change it, share it, personally or
commercially; anything you distribute or run as a network service on top of it has to
be AGPL-3.0 with its source available too. Bible text keeps its own licence.
