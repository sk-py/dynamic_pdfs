# Use the PDF workspace

## Connect a host application

Open **Administration ? Applications** as a master admin. Select an existing application or register a new ID. Enter the frontend origins (use HTTPS, or HTTP on localhost or 127.0.0.1 for testing), one origin per line, and save. New iframe loads use the saved list.

Select **Generate service key** and copy the displayed key to the host backend team through your secure handoff channel. If you lose the key, use **Replace service key** and update the backend. **Revoke key** stops new backend calls with that key. You can manage company links and template grants separately.

## First company setup

Suppose Northside uses CRM and HR. CRM calls the company `17` and HR calls it `804`. You can give each app a different invoice.

1. Open the library as a **Master Admin**, then open **Administration → Companies**. Search for Northside. Select it if it already exists, or register a new company by entering its name.
2. Select CRM and enter `17`. Select HR and enter `804`. Save. Northside now has one internal PDF company ID and two application links. When adding an application later, keep the existing links selected. A link with assigned copies cannot be removed.
3. Open **Role mappings**, select **Host authority**, choose CRM, enter the CRM authority key, and choose the matching PDF role. Repeat for HR using HR's own keys. Group Admin, Company Admin, Branch Admin, and User grants operate within the verified company. Master Admin grants global developer access. The built-in developer authority key is `MASTER_ADMIN`.
4. To make an exception for a person, choose **Individual user**, select application and company, and enter their external user ID and role. This overrides their ordinary host authority mapping for that company. Editing an ordinary role mapping or override takes effect on subsequent API requests.
5. In the library, create or edit a **source template** and save it. Imported Invoice and Service Breakdown layouts are available as starting points.
6. Open **Administration → Template assignments**. Select CRM, Northside, **Assign a new copy**, and the source. Name it *Northside service invoice*. Add grants. For example, grant Company Admin **Edit**, and grant Branch Admin **View** with branch ID `east`. You can also grant directly to a user ID. Leave branch empty for a company-wide grant.
7. Save, return to the library, and open the new copy. Change the branding in its header or footer and save. HR receives its own copy only when assigned one. Later edits to sources and copies are independent.
8. To change access, select the existing company copy on the assignment screen, edit its grants and save. An ordinary user needs a matching grant to see the copy. A host **backend** renders using the owning application and company. Keep the copy ID with the host's document configuration.

## Design and preview a document

Master admins can select **Delete** in the template library. Review the template name and confirm. Deleting a source permanently removes its assigned copies across applications and companies, including customized layouts and access grants. To remove one assignment, delete the company copy itself.

The library supports search by name or ID, shows the revision, and provides **View/Edit** and **View payload**. The latter shows a copyable render request using saved sample data. For a production render choose the company copy.

Choose **Header**, **Body**, or **Footer** above the editing area. Use bold, italic, headings H1–H3, bullet lists, and left/center/right alignment. Place the cursor in a block and open **Spacing** to adjust the gap before or after it. Choose **0 px** to close a gap, or **Template default** to restore the standard spacing. Inside a table this adjusts space around the table.

Use **Variable** and enter a key such as `customer.name`. At render time the server inserts the value from your data. Entering braces as normal body text leaves them as literal text. Adding a chip creates a missing sample field with an empty string. Existing values are preserved. You can edit or remove sample fields. Missing variables render blank.

### Choose a table type

Click a cell to target its table. **Table → Select whole table** selects the enclosing table, including one loaded from a saved template. Use **Table borders** to show or hide grid lines. For a fixed table, drag across adjacent cells and choose **Merge cells**, or use **Select row cells** or **Select column cells** first. **Split cell** reverses a merge. Drag the bottom edge of the last cell in a row to set its minimum height. Content can make it taller. Use **Vertical alignment** to align content at the top, center or bottom of the selected cells. On a dynamic table this setting applies to the generated cells.

**Spacing → Line height** controls lines within a paragraph or heading. **Remove paragraph or heading margins** closes the space around the current block. Existing layouts keep their original defaults.

New dynamic tables add a sample entry with empty rows and a starter column. Fill in its `key` and `value` (heading), or use the existing `label` spelling. Existing sample entries are preserved. Inside **Sample data**, Ctrl+F opens JSON search and the gutter arrows collapse objects and arrays. Ctrl+S saves and Ctrl+P previews while the editor has focus. On macOS use Command in place of Ctrl.

Select a dynamic table and open **Table → Use default header style** to turn its standard heading appearance on or off. The header stays visible either way. For a per-request override, send `useDefaultHeaderStyle` as a boolean alongside `columns` and `rows`. Omit it to use the saved template setting. Each column can set `headerTextStyle` for its own heading using the same properties as cell `textStyle`. For example, `{"key":"total","label":"Total","headerTextStyle":{"fontWeight":"bold","textAlign":"right"}}` makes just the Total heading bold and right-aligned, even with the default style off.

For a layout table, clear **Include header in new tables** before inserting. Dynamic tables also have an **Include header** checkbox. To change an existing table, click a cell or select the dynamic table placeholder, then open **Table**. **Toggle header row** switches the first row between labels and ordinary cells in a fixed table. **Table borders → Hide** removes the lines from that table in the editor and PDF.

- **Fixed layout:** Use **Table → Insert table**. Add/delete rows or columns, drag column widths, merge selected cells, or split a merged cell. Use a header row for column labels across printed pages.
- **Repeat one designed row:** Place the cursor in the row and select **Repeat row**. Enter a top-level array key such as `items`. Put chips such as `name` and `qty` in the row. A sample value of `{"items":[{"name":"Seal wire","qty":5},{"name":"Keypad","qty":1}]}` produces two rows. Item fields take precedence over root fields. Use `item.name` for an explicit item field or `this` for an array of strings. Select Repeat row again to remove repetition.
- **Columns and rows supplied by the host:** Choose **Dynamic table** and enter `table` for the example below. A dotted key such as `abc.tables.table` creates the table inside `abc → tables → table` in the sample data. Column order comes from the array, and each column key reads that field from its row.

```json
{
  "customer": { "name": "Northside" },
  "table": {
    "columns": [
      { "key": "part", "label": "Part name" },
      { "key": "photo", "label": "Photo", "type": "image" }
    ],
    "rows": [
      { "part": "Keypad", "photo": "https://assets.example.com/keypad.jpg" },
      { "part": "Seal wire", "photo": null }
    ]
  }
}
```

Replace the example URL with an image reachable from Gotenberg. An image column defaults to 80 px. Set `imageWidth` on its column definition for larger photos or a document scan (1–680 px). A missing image leaves a blank cell. The renderer allows up to 5,000 items per repeat or dynamic table and 50 columns per dynamic table.

Set image options directly on a row to override that column's defaults for every image in the row. Each option falls back independently. Width and height are numeric pixels (height 1–1200 px). A single dimension preserves proportions. With both dimensions, the image fits inside the specified box. Placement accepts `left`, `center`, or `right`.

```json
{
  "table": {
    "columns": [{"key":"photo","label":"Photo","type":"image","imageWidth":160,"imagePlacement":"center"}],
    "rows": [
      {"photo":"https://assets.example.com/front.jpg"},
      {"photo":"https://assets.example.com/detail.jpg","imageHeight":90,"imagePlacement":"right","imageLabel":"Valve detail","imageLabelPlacement":"top"}
    ]
  }
}
```

The [DU Breakdown create payload](examples/du-breakdown.create.json) demonstrates a report with request-defined columns, rows and image URLs. Post the file to `/api/v1/templates` using a master-admin editor session, then assign a company copy. For `/api/render`, send the company copy ID, host company ID and the contents of `sample` as `data`. Send extra photo-only rows when a finding has multiple pictures. Use an empty cell for a missing photo, and omit a table's data key to omit the whole table.

### Images and page layout

Keep the image URL as a string in the row. Add `imageLabel` and `imageLabelPlacement` alongside it, or set defaults on the image column. For example, a row can be `{"part":"Keypad assembly","image":"https://assets.example.com/keypad.jpg","imageLabel":"Front view","imageLabelPlacement":"top-right"}`. Use `top-left`, `top-center`, `top-right`, `bottom-left`, `bottom-center`, or `bottom-right`. The shorter `top` and `bottom` values follow the image alignment. The default is `bottom`. An empty row label hides a column caption. In **Sample data**, press **Ctrl+Space** inside a row or column for property suggestions, or inside a placement value for supported options.

- Select text and open **Text style** to choose a font, size, colour, highlight, underline, strikethrough, or link.
- Toggle **Show margin guides** to see the content boundary while editing. The guides follow the margins under **Page layout** and appear only in the editor. Use **Preview PDF** to check page breaks.
- Insert a static image with **Image URL** or upload a JPEG, PNG, GIF, or WebP up to 2 MB. For a logo supplied by the API, click in the document or a table cell, choose **Dynamic image**, and enter `company.logoUrl`. In sample or API data supply `{"company":{"logoUrl":"https://assets.example.com/logo.png"}}`. In a row repeated for `items`, enter `item.photoUrl` and supply a `photoUrl` on each item. The editor shows the field name and the PDF uses its image. Missing URLs leave the image out.
- Select an image to change its alignment, choose a preset size, or drag the width slider. Preview a PDF to check the printed dimensions.
- **Page layout** includes portrait/landscape orientation and independent margins in millimetres. Leave space for the header and footer. Choose **Every page**, **Document start only** for the header, or **Document end only** for the footer. A one-time header or footer occupies the respective page margin.
- Choose page numbers independently: off, a bare number, “Page 1”, “Page No 1”, or “Page 1 of 3”. Set the header/footer position and alignment. Older layouts containing `{page}` and `{total}` can use their existing counters.
- Enter watermark text to reveal opacity, tilt, font size, and colour controls. Clear the text to remove it.

### Save and hand off to a backend developer

1. Put example business values in **Sample data → JSON**. The editor expects the data object itself. The backend render request wraps this object under `data`.
2. Click **Preview PDF** to see the draft with sample values. Review page breaks, repeated rows, logos, and margins.
3. Click **Save template** to persist the layout and sample. If someone saved a newer revision, reopen it and reapply your changes.
4. In the library, use **View payload → Copy JSON** on the company copy. Give the host developer its template ID and expected field names. The backend replaces sample values with the authorized record's data. [Render API](api.md)
 
The render API downloads remote images in the header, body, tables and footer before printing. Each URL must work from the API without browser cookies and return an image content type. Public HTTP and HTTPS URLs, including signed URLs, are supported. Each download has a 5 MiB limit and the combined embedded remote images have a 24 MiB limit.

Preview allows up to 5 seconds per image and 10 seconds overall for image downloads. If a download fails or exceeds the limits, the preview marks the missing image with its hostname. Final PDF generation reports an error if it cannot embed a required remote image.
