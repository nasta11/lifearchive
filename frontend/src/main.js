import './style.css'
import { getContract } from './lib/contract.js'

document.querySelector('#app').innerHTML = `
  <h1>LifeArchive</h1>

  <button id="connect">Connect Wallet</button>
  <button id="register">Register Proof</button>
  <button id="read">Read My Entry</button>

  <pre id="output"></pre>
`

const out = document.getElementById("output")

let contract = null

document.getElementById("connect").onclick = async () => {
  try {
    contract = await getContract()
    out.textContent = "Connected to contract: " + await contract.getAddress()
  } catch(e) {
    out.textContent = e.message
  }
}

document.getElementById("register").onclick = async () => {
  try {
    if (!contract) contract = await getContract()

    out.textContent = "Sending transaction..."

    const tx = await contract.register("My first proof")

    out.textContent = "TX sent: " + tx.hash

    await tx.wait()

    out.textContent = "Proof registered successfully"
  } catch(e) {
    out.textContent = e.message
  }
}

document.getElementById("read").onclick = async () => {
  try {
    if (!contract) contract = await getContract()

    const signer = await contract.runner.getSigner()

    const addr = await signer.getAddress()

    const entry = await contract.getEntry(addr)

    out.textContent = JSON.stringify(entry, null, 2)

  } catch(e) {
    out.textContent = e.message
  }
}
