const { createApp } = require("./app");
const taskRepository = require("./taskRepository");

const app = createApp(taskRepository);
const PORT = Number(process.env.PORT) || 3000;

async function start() {
  try {
    await taskRepository.initialize();
    app.listen(PORT, "0.0.0.0", () => {
      console.log(`Server is listening on port ${PORT}`);
    });
  } catch (error) {
    console.error("Could not initialize the database:", error.message);
    process.exitCode = 1;
    await taskRepository.close();
  }
}

if (require.main === module) start();

module.exports = { app, start };
