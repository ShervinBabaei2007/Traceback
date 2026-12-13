function startup(config) {
  return config.port; // BUG: config is null
}

startup(null);
