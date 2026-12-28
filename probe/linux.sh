set -x
cat > /tmp/mk.mjs <<'E'
const W=process.env.GITHUB_WORKSPACE+"/worker-environments/drivers/windows/";
const {Images}=await import(W+"registry.ts");const {flatten}=await import(W+"layers.ts");const {ARCHIVE_END}=await import(W+"tar.ts");const {guestSettings}=await import(W+"root.ts");
import {writeFileSync} from "node:fs";
const i=await new Images("/tmp/images").get("alpine/git","amd64");
for await(const b of flatten(i.layers,e=>({...e,uid:e.uid+100000,gid:e.gid+100000})))process.stdout.write(b);process.stdout.write(ARCHIVE_END);
writeFileSync("/tmp/settings",guestSettings({run:"/run/workenv",root:"/tmp/env",cgroup:"/sys/fs/cgroup/workenv-t",shift:"100000",host:"abc",cpus:"1",memory:"512",network:process.argv[2],slirp:"/tmp/slirp",user:"",env:[...i.settings.env,"WORKENV_WORKSPACE=/workspace"],keeper:"trap 'exit 0' TERM; while :; do sleep 5 & wait $!; done",args:"0 900"}));
E
curl -fsSLo /tmp/slirp https://github.com/rootless-containers/slirp4netns/releases/download/v1.3.8/slirp4netns-x86_64; chmod +x /tmp/slirp
mkdir -p /tmp/env; node /tmp/mk.mjs open > /tmp/e.tar; tar -xpf /tmp/e.tar -C /tmp/env --numeric-owner; ls -la /tmp/env | head -5
G=$GITHUB_WORKSPACE/worker-environments/drivers/windows/guest
perl $G/start.pl /tmp/settings > /tmp/log 2>&1 &
sleep 3; cat /tmp/log; cat /run/workenv/pid; cat /run/workenv/network.log | tail -5
x(){ perl $G/exec.pl /tmp/settings "$@"; echo "code $?"; }
mkdir -p /tmp/env/workspace; x task 0 /bin/sh -c ' id; cat /proc/self/uid_map; hostname; ls -la /dev; mount; cat /sys/fs/cgroup/memory.max /sys/fs/cgroup/cpu.max; ps; ls -la /'
x task 0 sh -c 'echo nameserver 10.0.2.3 >/etc/resolv.conf; ip addr; wget -q -O - http://example.com | head -3'
WORKENV_V_0='a b' x task 1 FOO sh -c 'printf "%s|" "$FOO" "$1"; echo err >/dev/stderr; echo hi > /proc/1/x; exit 37' x "q'uo\"te"
x task 0 nosuch
(perl $G/exec.pl /tmp/settings task 0 sh -c 'sleep 600 & sleep 601') & sleep 1; pkill -KILL -f 'exec.pl /tmp/settings task 0 sh' ; sleep 1; x task 0 ps; ls /sys/fs/cgroup/workenv-t
x task 0 sh -c 'echo 1 > /sys/fs/cgroup/memory.max; mount -t tmpfs x /mnt; echo b > /proc/sysrq-trigger; mknod /tmp/a b 8 0; true'
set +x
for r in $(seq 1 60); do for k in 1 2 3 4 5; do (perl $G/exec.pl /tmp/settings task 0 true; echo $? >>/tmp/codes) & done; wait $(jobs -p | tail -n +2); done
echo STRESS; sort /tmp/codes | uniq -c
sed 's/LOCK_EX | LOCK_NB/LOCK_SH/' $G/exec.pl > /tmp/broken.pl; rm /tmp/codes
for r in $(seq 1 60); do for k in 1 2 3 4 5; do (perl /tmp/broken.pl /tmp/settings task 0 true; echo $? >>/tmp/codes) & done; wait $(jobs -p | tail -n +2); done
echo BROKEN; sort /tmp/codes | uniq -c
set -x
x task 0 sh -c 'kill 1; sleep 3'; sleep 1; cat /run/workenv/pid; x task 0 true; ls /sys/fs/cgroup/workenv-t; jobs
