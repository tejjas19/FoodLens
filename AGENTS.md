<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Food photo analysis runs in a requireSupabaseAuth server function (src/lib/food.functions.ts) calling the AI Gateway Responses API with a strict JSON schema — keeps the key server-side and output shape guaranteed.
- Meal and community images live in private storage buckets, shown via signed URLs — workspace blocks public buckets.
