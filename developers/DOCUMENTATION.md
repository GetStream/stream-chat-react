# Documenting the SDK

The integrator docs are published at [getstream.io/chat/docs/sdk/react](https://getstream.io/chat/docs/sdk/react/). Stream's team maintains them.

When your change affects the API or the behavior integrators see:

1. **Document it in the code.** Exported components, hooks, props and types carry JSDoc that describes their whole contract. A replaced API gets `@deprecated` with a reason and a link (see [DEPRECATIONS.md](./DEPRECATIONS.md)).
2. **Describe it in the pull request.** Say what changes for integrators and show how to use it, in the template's "Goal" and "Implementation details". The maintainers update the published docs from it.
3. **Update the migration guides in this repo** when the change affects upgrading from v14: [`ai-docs/ai-migration-v14-v15.md`](../ai-docs/ai-migration-v14-v15.md) and [`ai-docs/i18n-v15-migration.md`](../ai-docs/i18n-v15-migration.md).
4. **Keep the examples compiling.** Code in `examples/` that uses a changed API is updated in the same pull request.
