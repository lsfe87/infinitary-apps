// Repeats the kit's check 9 on a driver and shows what is inside when one round sticks.
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
const W = new URL("../worker-environments/", import.meta.url);
const { Bench } = await import(new URL("kit/bench.ts", W));
const { attachJournal, startWithJournal } = await import(new URL("lib/journal.ts", W));
const bench = new Bench({ command: process.argv[2], args: process.argv.slice(3), env: process.env }, "docker.io/alpine/git@sha256:9715cfe170c5ace9f686bf65e325bca30296b8ad7ba20a910e4db2df17a224d5");
bench.facts = await bench.connection.request("initialize", { protocolVersion: "0.1" });
bench.shared = await bench.create(bench.spec());
const { id } = bench.shared;
const H = "/tmp/h";
for (const [n, f] of [["worker.sh", "kit/worker.sh"], ["attach.sh", "helpers/attach.sh"]])
  await bench.sh(id, `mkdir -p ${H} && cat >${H}/${n}`, { input: await readFile(new URL(f, W), "utf8") });
const REQ = ["initialize", "session/new", "session/prompt"].map((method, i) => ({ jsonrpc: "2.0", id: i + 1, method, params: {} }));
const ALLOW = { jsonrpc: "2.0", id: "ask", result: { outcome: { outcome: "selected", optionId: "allow" } } };
const until = Date.now() + 150_000;
let good = 0, bad = 0;
async function round(n) {
  const J = `/tmp/j-${n}`; let at = "start"; const seen = [];
  const work = (async () => {
    const start = bench.starter(id);
    await startWithJournal(start, J, ["sh", "-c", `export WORKENV_HOME=${J}; exec sh ${H}/worker.sh ${J}`]);
    for (const [last, answers] of [[11, REQ], [32, []]]) {
      at = `attach to ${last}`;
      const s = await attachJournal(start, { helper: `${H}/attach.sh`, folder: J }, seen.length);
      for (const a of answers) s.send(a);
      for await (const { message } of s.frames) { seen.push(message); if (message.id === "ask") s.send(ALLOW); if (seen.length === last) break; }
      at = `detach at ${seen.length}/${last}`;
      await s.detach();
    }
    return true;
  })().catch((e) => `failed: ${e.message}`);
  const ok = await Promise.race([work, new Promise((r) => setTimeout(() => r("stuck"), 8_000))]);
  if (ok === true) return good++;
  bad++;
  console.log(`round ${n} ${ok} at ${at}, saw ${seen.length}`);
  if (bad < 4) console.log((await bench.run(id, ["sh", "-c", `ps -o pid,ppid,pgid,sid,args 2>/dev/null || ps; ls -la ${J}; wc -l ${J}/*json; head -c 900 ${J}/inbox.ndjson; for p in /proc/[0-9]*; do echo $p $(cat $p/cgroup) $(tr '\\0' ' ' <$p/cmdline | cut -c1-80); done`])).stdout);
}
for (let n = 0; Date.now() < until && bad < 6; n += 2) await Promise.all([round(n), n % 4 ? round(n + 1) : undefined]);
console.log(`good ${good} bad ${bad}`);
await Promise.race([bench.cleanUp(), new Promise((r) => setTimeout(r, 30_000))]);
process.exit(0);
