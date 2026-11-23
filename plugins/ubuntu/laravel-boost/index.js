import { Plugin } from '@opencode/plugin';
import { canRunBoost } from './availability.mjs';

export default Plugin.define({
  id: 'laravel-boost-ubuntu',
  async setup(ctx) {
    if (!await canRunBoost(ctx.location.directory, process.env.PATH)) {
      await ctx.mcp.transform((editor) => {
        editor.update('laravel-boost', (server) => {
          server.disabled = true;
        });
      });
    }
  },
});
