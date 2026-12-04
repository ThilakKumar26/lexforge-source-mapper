# Lexforge Source Mapper

Build a simple, polished LexForge prototype for reviewing a product feature against regulations.

Users can enter a feature and paste statute sections with jurisdiction, section number, and exact text. Show obligations and possible conflicts in a matrix, quoting the exact supporting text. Every legal claim must link to a pasted excerpt; never invent citations. Mark unsupported claims “Not established by provided sources.”

Suggest a technical workaround and draft a short architecture and policy spec based only on cited text. Let users add an amended section and re-run the review, highlighting affected results.

Display: “Compliance-engineering draft, not formal legal counsel.” Never suggest removing or weakening statutory rights or deadlines for business convenience. Keep the first version focused; use no backend or integrations.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://lexforge-source-mapper.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/74325b01-f61f-45aa-b2b5-dde79ceae3fb).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
