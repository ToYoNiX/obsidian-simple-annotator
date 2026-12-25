# Simple Annotator

Highlight a PDF in Obsidian while you read. Every highlight goes to the note of that book, so you can turn them into your own notes later.

While you read, you don't have to think about notes: select, pick a color, keep reading.

## Demo

### PC

![Highlighting a passage and a figure with a mouse](docs/pc.gif)

### Phone

![Highlighting a passage and a figure with a finger](docs/phone.gif)

## Set up a book

Link the PDF in the `up` property of the book's note:

```yaml
---
up: "[[Book.pdf]]"
---
```

That's all. Open the PDF and start reading. The note doesn't have to be open. A PDF belongs to one note; if two notes link it in `up`, the plugin tells you which ones and writes to neither.

## Annotate

| | Mouse | Finger |
| --- | --- | --- |
| **Text** | Select it, then right-click the selection | Long-press to select, adjust the handles, then long-press the selection |
| **A part of the page** | Right-click where there is no text | Long-press where there is no text |
| **Change a color, or delete** | Right-click a highlight | Long-press a highlight |

Then tap a color. For a part of the page, choose **Annotate region** and drag a box first. This is for figures and scanned books without text, or for when you don't feel like selecting.

Each annotation is added at the end of the `## Annotations` section:

```markdown
> [!PDF|255,208,0] [[Book.pdf#page=12&selection=4,0,6,31&color=255,208,0|Book, p.12]]
> The passage.

> [!PDF|234,82,82] [[Book.pdf#page=40&rect=56,385,392,568&color=234,82,82|Book, p.40]]
> ![[Book.pdf#page=40&rect=56,385,392,568]]
```

A region is shown as an image that is drawn from the PDF each time, so no image file is saved.

### Over more than one page

Both kinds can go on over the next pages. It stays one annotation: its link goes to the page where it starts, and `next=` in the link has the parts on the other pages.

Selected text includes any headers, footers and page numbers between the two pages, because the plugin doesn't remove them. If they get in the way, use **Annotate region** instead: the image shows the pages as they are, with a black bar between them.

## Your notes are the only storage

The PDF is never changed. The highlights you see in it are drawn from the links in the book's note:

- Only the book's own note counts, the one with the PDF in `up`. A link to a passage in any other note is just a link.
- Move a block to another section of that note, and its highlight stays.
- Delete the block, and its highlight is gone.
- Click its link to go to the passage. Double-click a highlight to go to its block.

## Settings

- **Property**: `up` by default.
- **Heading**: the section for the annotations.
- **Template**: the block for each annotation.
- **Colors**: the colors in the menu. Changing them doesn't change the annotations you already have.

## Install

Copy `main.js`, `manifest.json` and `styles.css` from a release to `.obsidian/plugins/simple-annotator/` in your vault, and enable the plugin. Disable PDF++ first, because both add their own menu to PDFs.

Tested on Obsidian 1.15.1 and 1.16.2.

It is made for desktop and Android. It isn't tested on iOS, where a long press works differently; contributions are welcome.

## Development

```sh
nix develop
pnpm install
pnpm lint
pnpm test
pnpm build
```

## Credits

Simple Annotator is based on two projects:

- [PDF++](https://github.com/RyotaUshio/obsidian-pdf-plus) by [Ryota Ushio](https://github.com/RyotaUshio), for annotations that are plain links in your notes. This project started as a fork of it.
- [Annotator](https://github.com/elias-sundqvist/obsidian-annotator) by [Elias Sundqvist](https://github.com/elias-sundqvist), for the idea that a note says which file it annotates. None of its code is used.

If you find this useful, please consider supporting them.

## License

[MIT](LICENSE). The parts that come from PDF++ are © Ryota Ushio, under the same license.
