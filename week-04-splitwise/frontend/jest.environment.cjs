const { TestEnvironment } = require('jest-environment-jsdom');

// jsdom has no Fetch API, which React Router and the API client need.
module.exports = class extends TestEnvironment {
  async setup() {
    await super.setup();
    Object.assign(this.global, {
      TextEncoder,
      TextDecoder,
      Headers,
      Request,
      Response,
      AbortController,
      AbortSignal,
    });
  }
};
