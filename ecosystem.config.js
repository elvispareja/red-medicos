module.exports = {
  apps: [
    {
      name: "red-medicos",
      cwd: "/home/debian/red-medicos",
      script: "node_modules/next/dist/bin/next",
      args: "start -H 0.0.0.0 -p 3000",
      instances: 1,
      exec_mode: "fork",
      env: {
        NODE_ENV: "production",
        PORT: "3000",
      },
      max_memory_restart: "500M",
    },
  ],
};
