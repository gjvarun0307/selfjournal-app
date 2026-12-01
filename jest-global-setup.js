// Every test runs in one zone with DST changes, so day and reminder tests cross real transitions on any machine.
// Setting TZ inside a test file has no effect: Jest gives each test file its own copy of process.env.
module.exports = () => {
  process.env.TZ = "Europe/London";
};
