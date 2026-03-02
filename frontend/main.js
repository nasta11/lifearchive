import { ethers } from "ethers";

const CONTRACT_ADDRESS = import.meta.env.VITE_CONTRACT_ADDRESS;
const W3S_TOKEN = import.meta.env.VITE_W3S_TOKEN;
const BASE_SEPOLIA_CHAIN_ID = Number(import.meta.env.VITE_BASE_SEPOLIA_CHAIN_ID || 84532);

const abi = [
  "function register(bytes32 docHash, string cid, bytes32 metaHash) external",
  "function getEntry(bytes32 docHash) external view returns (tuple(address owner,uint64 createdAt,bytes32 metaHash,string cid))",
  "event Registered(address indexed owner, bytes32 indexed docHash, bytes32 indexed metaHash, string cid, uint64 createdAt)"
];

document.querySelector("#app").innerHTML = `
  <div style="font-family: system-ui; max-width: 820px; margin: 40px auto;">
    <h1>LifeArchive (Base Sepolia) — Proof Vault</h1>
    <p style="opacity:.75;">
      Файл никогда не уходит в сеть открытым: SHA-256 и AES-GCM выполняются локально в браузере.
      В IPFS отправляется только шифротекст.
    </p>

    <button id="connect">Connect MetaMask</button>
    <div id="wallet" style="margin:12px 0;"></div>
    <hr/>

    <h3>1) Anchor new file</h3>
    <input id="file" type="file" />
    <div style="margin-top:10px;">
      <label>Meta label (не пиши "паспорт", лучше "doc_v1")</label><br/>
      <input id="label" placeholder="doc_v1" style="width:100%; padding:8px;" />
    </div>

    <button id="anchor" style="margin-top:12px;">Encrypt → Upload to IPFS → Register on-chain</button>

    <div id="out" style="margin-top:14px; white-space: pre-wrap; background:#f6f6f6; padding:12px; border-radius:8px;"></div>

    <hr/>
    <h3>2) Verify file</h3>
    <input id="verifyFile" type="file" />
    <button id="verify" style="margin-top:12px;">Verify</button>
    <div id="verifyOut" style="margin-top:14px; white-space: pre-wrap; background:#f6f6f6; padding:12px; border-radius:8px;"></div>

    <hr/>
    <h3>3) My Archive</h3>
    <button id="loadMy">Load my entries</button>
    <div id="archiveOut" style="margin-top:14px; background:#f6f6f6; padding:12px; border-radius:8px;"></div>
  </div>
`;

let provider, signer, contract;

const $ = (id) => document.getElementById(id);
const out = (s) => ($("out").textContent = s);
const vout = (s) => ($("verifyOut").textContent = s);
const aout = (s) => ($("archiveOut").innerHTML = s);

async function sha256(arrayBuffer) {
  const hashBuf = await crypto.subtle.digest("SHA-256", arrayBuffer);
  return new Uint8Array(hashBuf);
}

// AES-GCM encrypt: returns {cipherBytes, ivBytes, keyBytes}
async function encryptAesGcm(plainBuf) {
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipherBuf = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plainBuf);
  const rawKey = new Uint8Array(await crypto.subtle.exportKey("raw", key));
  return { cipherBytes: new Uint8Array(cipherBuf), ivBytes: iv, keyBytes: rawKey };
}

function packEncrypted(ivBytes, cipherBytes) {
  // format: "LFA1"(4) + ivLen(1) + iv + cipher
  const magic = new TextEncoder().encode("LFA1");
  const ivLen = new Uint8Array([ivBytes.length]);
  const packed = new Uint8Array(magic.length + ivLen.length + ivBytes.length + cipherBytes.length);

  let o = 0;
  packed.set(magic, o); o += magic.length;
  packed.set(ivLen, o); o += 1;
  packed.set(ivBytes, o); o += ivBytes.length;
  packed.set(cipherBytes, o); o += cipherBytes.length;

  return packed;
}

function unpackEncrypted(packedBytes) {
  if (!(packedBytes instanceof Uint8Array)) packedBytes = new Uint8Array(packedBytes);

  const magic = new TextDecoder().decode(packedBytes.slice(0, 4));
  if (magic !== "LFA1") throw new Error("Unknown encrypted format (magic mismatch)");

  const ivLen = packedBytes[4];
  const ivStart = 5;
  const ivEnd = ivStart + ivLen;

  const ivBytes = packedBytes.slice(ivStart, ivEnd);
  const cipherBytes = packedBytes.slice(ivEnd);
  return { ivBytes, cipherBytes };
}

async function decryptAesGcm(cipherBytes, ivBytes, keyBytes) {
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "AES-GCM" }, false, ["decrypt"]);
  const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv: ivBytes }, key, cipherBytes);
  return new Uint8Array(plainBuf);
}

function b64ToBytes(b64) {
  const bin = atob((b64 || "").trim());
  return new Uint8Array([...bin].map((c) => c.charCodeAt(0)));
}

function downloadBytes(bytes, filename) {
  const blob = new Blob([bytes], { type: "application/octet-stream" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

async function metaHashFromLabel(label) {
  const bytes = new TextEncoder().encode(label || "");
  const h = await crypto.subtle.digest("SHA-256", bytes);
  return ethers.hexlify(new Uint8Array(h));
}

async function ensureBaseSepolia() {
  if (!window.ethereum) throw new Error("MetaMask не найден");

  const chainIdHex = await window.ethereum.request({ method: "eth_chainId" });
  const chainId = parseInt(chainIdHex, 16);
  if (chainId === BASE_SEPOLIA_CHAIN_ID) return;

  try {
    await window.ethereum.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: "0x" + BASE_SEPOLIA_CHAIN_ID.toString(16) }],
    });
  } catch (e) {
    if (e.code === 4902) {
      await window.ethereum.request({
        method: "wallet_addEthereumChain",
        params: [{
          chainId: "0x" + BASE_SEPOLIA_CHAIN_ID.toString(16),
          chainName: "Base Sepolia",
          nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 },
          rpcUrls: ["https://sepolia.base.org"],
          blockExplorerUrls: ["https://sepolia.basescan.org"]
        }]
      });
    } else {
      throw e;
    }
  }
}

async function uploadToWeb3Storage(uint8Array, filename) {
  if (!W3S_TOKEN) throw new Error("Нет VITE_W3S_TOKEN в frontend/.env");

  const blob = new Blob([uint8Array], { type: "application/octet-stream" });
  const form = new FormData();
  form.append("file", blob, filename);

  const res = await fetch("https://api.web3.storage/upload", {
    method: "POST",
    headers: { Authorization: `Bearer ${W3S_TOKEN}` },
    body: form,
  });

  if (!res.ok) {
    const t = await res.text();
    throw new Error("IPFS upload failed: " + t);
  }

  const data = await res.json();
  return data.cid;
}

$("connect").onclick = async () => {
  try {
    await ensureBaseSepolia();
    provider = new ethers.BrowserProvider(window.ethereum);
    await provider.send("eth_requestAccounts", []);
    signer = await provider.getSigner();

    const addr = await signer.getAddress();
    $("wallet").textContent = `Connected: ${addr}`;

    if (!CONTRACT_ADDRESS) throw new Error("Нет VITE_CONTRACT_ADDRESS в frontend/.env");
    contract = new ethers.Contract(CONTRACT_ADDRESS, abi, signer);

    out("Ready.");
    vout("");
    aout("");
  } catch (e) {
    $("wallet").textContent = "Error: " + (e?.message || e);
  }
};

$("anchor").onclick = async () => {
  try {
    if (!contract) throw new Error("Сначала Connect MetaMask");
    const f = $("file").files?.[0];
    if (!f) throw new Error("Выбери файл");

    out("Reading file…");
    const plainBuf = await f.arrayBuffer();

    out("Computing SHA-256(doc)…");
    const docHashBytes = await sha256(plainBuf);
    const docHashHex = ethers.hexlify(docHashBytes);

    out("Encrypting AES-GCM locally…");
    const { cipherBytes, ivBytes, keyBytes } = await encryptAesGcm(plainBuf);
    const packed = packEncrypted(ivBytes, cipherBytes);

    out("Uploading encrypted blob to IPFS (web3.storage)…");
    const cid = await uploadToWeb3Storage(packed, `${f.name}.lfa1.enc`);

    const label = $("label").value?.trim() || "doc_v1";
    const metaHash = await metaHashFromLabel(label);

    out(
      `docHash: ${docHashHex}\n` +
      `metaHash: ${metaHash}\n` +
      `CID(encrypted): ${cid}\n\n` +
      `Sending tx…`
    );

    const tx = await contract.register(docHashHex, cid, metaHash);
    out(`Tx sent: ${tx.hash}\nWaiting confirmation…`);
    await tx.wait();

    const keyB64 = btoa(String.fromCharCode(...keyBytes));

    out(
      `✅ Registered!\n` +
      `Tx: ${tx.hash}\n` +
      `docHash: ${docHashHex}\n` +
      `CID: ${cid}\n\n` +
      `IMPORTANT — save this decryption key (Base64):\n${keyB64}\n\n` +
      `Если потеряешь ключ — файл не расшифровать.`
    );
  } catch (e) {
    out("Error: " + (e?.message || e));
  }
};

$("verify").onclick = async () => {
  try {
    if (!contract) throw new Error("Сначала Connect MetaMask");
    const f = $("verifyFile").files?.[0];
    if (!f) throw new Error("Выбери файл для проверки");

    vout("Reading file…");
    const buf = await f.arrayBuffer();
    const docHashBytes = await sha256(buf);
    const docHashHex = ethers.hexlify(docHashBytes);

    vout("Fetching on-chain entry…");
    const entry = await contract.getEntry(docHashHex);

    vout(
      `✅ Found on-chain\n` +
      `docHash: ${docHashHex}\n` +
      `owner: ${entry.owner}\n` +
      `createdAt: ${new Date(Number(entry.createdAt) * 1000).toISOString()}\n` +
      `metaHash: ${entry.metaHash}\n` +
      `CID: ${entry.cid}\n`
    );
  } catch (e) {
    vout("Not found / Error: " + (e?.message || e));
  }
};

$("loadMy").onclick = async () => {
  try {
    if (!contract) throw new Error("Сначала Connect MetaMask");

    const addr = await signer.getAddress();
    aout("Loading events from Base Sepolia…");

    const filter = contract.filters.Registered(addr);
    const events = await contract.queryFilter(filter, 0, "latest");

    if (events.length === 0) {
      aout("No entries found.");
      return;
    }

    let html = `<b>${events.length} entries:</b><br/><br/>`;

    for (const e of events.reverse()) {
      const { docHash, metaHash, cid } = e.args;
      const block = await e.getBlock();
      const date = new Date(block.timestamp * 1000).toISOString();

      html += `
        <div style="margin-bottom:12px; padding:8px; background:white; border-radius:6px;">
          <b>Date:</b> ${date}<br/>
          <b>docHash:</b> ${docHash}<br/>
          <b>metaHash:</b> ${metaHash}<br/>
          <b>CID:</b>
          <a href="https://${cid}.ipfs.w3s.link" target="_blank" rel="noreferrer">${cid}</a><br/>
          <b>Tx:</b>
          <a href="https://sepolia.basescan.org/tx/${e.transactionHash}" target="_blank" rel="noreferrer">
            ${e.transactionHash.slice(0, 12)}…
          </a>

          <div style="margin-top:10px; display:flex; gap:8px; flex-wrap:wrap;">
            <input
              data-key-input="${cid}"
              placeholder="Paste key (Base64)"
              style="flex:1; min-width:260px; padding:8px;"
            />
            <button data-decrypt-btn="${cid}" data-doc="${docHash}">Download & Decrypt</button>
          </div>
        </div>
      `;
    }

    aout(html);

    // handlers for decrypt buttons
    for (const btn of document.querySelectorAll("button[data-decrypt-btn]")) {
      btn.onclick = async () => {
        const cid = btn.getAttribute("data-decrypt-btn");
        const docHash = btn.getAttribute("data-doc");
        const input = document.querySelector(`input[data-key-input="${cid}"]`);
        const keyB64 = input?.value || "";

        try {
          if (!keyB64.trim()) throw new Error("Paste key (Base64) first");

          btn.disabled = true;
          btn.textContent = "Downloading…";

          const url = `https://${cid}.ipfs.w3s.link`;
          const res = await fetch(url);
          if (!res.ok) throw new Error("IPFS download failed: " + (await res.text()));
          const packedBuf = new Uint8Array(await res.arrayBuffer());

          btn.textContent = "Decrypting…";

          const { ivBytes, cipherBytes } = unpackEncrypted(packedBuf);
          const keyBytes = b64ToBytes(keyB64);
          const plainBytes = await decryptAesGcm(cipherBytes, ivBytes, keyBytes);

          // integrity check
          const checkHash = ethers.hexlify(await sha256(plainBytes.buffer));
          if (checkHash.toLowerCase() !== docHash.toLowerCase()) {
            throw new Error("Integrity check failed: wrong key or corrupted data");
          }

          btn.textContent = "Saving…";
          downloadBytes(plainBytes, `lifearchive_${docHash.slice(0, 10)}.bin`);

          btn.textContent = "Done ✅";
          setTimeout(() => {
            btn.textContent = "Download & Decrypt";
            btn.disabled = false;
          }, 1200);
        } catch (err) {
          alert("Decrypt error: " + (err?.message || err));
          btn.textContent = "Download & Decrypt";
          btn.disabled = false;
        }
      };
    }
  } catch (e) {
    aout("Error: " + (e?.message || e));
  }
};
