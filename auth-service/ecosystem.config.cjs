module.exports = {
  apps: [{
    name: 'auth-service',
    cwd: __dirname,
    script: './dist/main.js',
    instances: 1,
    exec_mode: 'fork',
    autorestart: true,
    watch: false,
    max_memory_restart: '300M',
    env: {
      NODE_ENV: 'production',
      PORT: 2410,
    },
  }],
};
