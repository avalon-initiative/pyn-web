---
title: 'Your own sign-in pictures'
description: 'Add a picture to the sign-in page by putting a file in a folder of the web app container, with no release and no restart.'
audience: operator
---

# Your own sign-in pictures

The sign-in page shows a picture beside the form, one of several chosen at random each time the page opens. Whoever runs the
web app can add pictures of their own: put a file in a folder of the container. There is no release and no restart, and the
built-in pictures can stay or go.

## Adding a picture

The container looks in `/usr/share/pyn/sign-in-pictures`, empty by default. Mount a folder there, read-only:

```bash
docker run ... --volume /srv/pyn/pictures:/usr/share/pyn/sign-in-pictures:ro \
  ghcr.io/avalon-initiative/pyn-web:v<X.Y.Z>
```

On Kubernetes the folder is a volume: a ConfigMap (put an SVG in `data`, a PNG, WebP or JPEG in `binaryData`; a ConfigMap
holds up to 1 MiB in all, so larger photos need a persistent volume or another volume type), mounted at that path without
`subPath`, so that a changed ConfigMap reaches the running container. With the Helm chart, add the volume to
`web.extraVolumes` and the mount to `web.extraVolumeMounts`. A file copied into the mounted folder shows on the next
opening of the sign-in page; a changed file may take up to a minute, because browsers keep pictures that long.

| File name         | Meaning                                                                                                                       |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `name.svg`        | A picture. `.png`, `.webp`, `.jpg` and `.jpeg` work the same, in any letter case.                                             |
| `name.dark.<ext>` | The dark version of `name.<ext>`, whatever the type of either (a PNG can have an SVG for dark). A dark file alone is ignored. |
| anything else     | Not used and not served: other types, names that start with a dot, and folders inside the folder.                             |

A file over 2 MB is not used, and the listing says how large each file is. A dark version over 2 MB is ignored and the
light picture shows in both themes.

The page works the same with an empty folder, a missing one or a slow one: the form never waits for the pictures. The
picture side stays plain for a moment (at most a second) while the folder is read, and a missing, slow or broken answer
leaves the built-in pictures. A picture that is shown is never replaced by another.

## Built-in pictures

`PYN_BUILT_IN_PICTURES` (default `true`) says whether the built-in pictures are chosen from too. With `false`, only yours
are: with an empty or missing folder (or an answer that fails) the page shows the plain side.

## What is served

- `/sign-in-pictures/` answers with a JSON list of the folder: name, type, size and time of each entry, no paths. nginx
  cannot filter that list, so it names every entry that does not start with a dot, whatever its type; the app uses only the
  images, and other files are never served. Keep nothing else in this folder.
- A picture is served only for the four image types, with its own type, `X-Content-Type-Options: nosniff` and a policy
  that lets nothing run (`default-src 'none'; sandbox`), so an SVG opened by its address runs no script. It is cached for a
  minute.
- A link is followed only when it and its target have the same owner, which keeps a ConfigMap volume working. nginx cannot
  tell a link out of the folder from one inside it (a ConfigMap is made of links), so the folder is trusted input: mount
  only what you mean to show.
- The app shows a picture in an `img` and never puts it into the page as markup. The folder holds public files: anyone who
  can reach the web app can read them.

## Recommendations

| Topic        | Recommended                                                                                                       |
| ------------ | ----------------------------------------------------------------------------------------------------------------- |
| Shape        | 16:10, landscape                                                                                                  |
| Size         | 2560 x 1600 for PNG, WebP and JPEG, at least 1920 x 1200; an SVG has no fixed size                                |
| Format       | SVG for drawings, WebP for photos                                                                                 |
| File size    | under 500 KB; a file over 2 MB is not used                                                                        |
| What matters | in the middle 45% of the width and the middle 40% of the height: the picture fills its side and the edges are cut |
| Keep calm    | the bottom 15% of the height in the left two thirds of the width, where the card with the line is                 |
| Text         | none in the picture: it cannot be translated and may be cut off                                                   |
| Dark version | recommended; without one the same picture shows in both themes                                                    |
| Rights       | only pictures you may use                                                                                         |

The picture fills the side beside the form (`object-fit: cover`, centred), so what is visible depends on the window.
Measured on the layout with a 16:10 picture that has a grid on it:

| Window            | Side beside the form     | Visible of the picture                         | Card with the line (of the picture) |
| ----------------- | ------------------------ | ---------------------------------------------- | ----------------------------------- |
| 1920 x 1080       | 1472 x 1080              | 85% of the width, all of the height            | x 9% to 34%, y from 91%             |
| 1440 x 900        | 992 x 900                | 69% of the width, all of the height            | x 18% to 48%, y from 89%            |
| 1024 x 768        | 576 x 768                | 47% of the width, all of the height            | x 29% to 64%, y from 88%            |
| 390 x 844 (phone) | 375 x 95 band at the top | all of the width, the middle 41% of the height | no card                             |

The form column is 27 rem wide, so a narrower window leaves a narrower picture; below 56 rem the picture side becomes the
band at the top. The numbers above are why the recommendations ask for the middle of the picture: at 1024 pixels wide
only the middle 47% of the width is visible. The card holds one line of the app's text; a longer line in another language
may be taller, hence the 15%.
