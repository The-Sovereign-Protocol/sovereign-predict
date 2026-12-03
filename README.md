
![Sovereign Predict Banner](./public/images/readme-hero-banner.png)
<div align="center">
  <img src="./public/images/logo-square.png" alt="Sovereign Predict Logo" width="120" />
  <h1>Sovereign Predict</h1>
  <p><strong>Trade Truth. Monetize Attention. Built at the Speed of Solana.</strong></p>

  <p>
    <a href="https://solana.com"><img src="https://img.shields.io/badge/Network-Solana-14F195?style=for-the-badge&logo=solana&logoColor=black" alt="Solana" /></a>
    <a href="./public/docs/Sovereign_Predict_Whitepaper_v2.pdf"><img src="https://img.shields.io/badge/Docs-Whitepaper_v1.0-00F0FF?style=for-the-badge" alt="Whitepaper" /></a>
    <a href="./public/docs/Sovereign_Predict_Pitch_Deck-v2.pdf"><img src="https://img.shields.io/badge/Deck-Pitch_Deck-B829EA?style=for-the-badge" alt="Pitch Deck" /></a>
    <a href="#license"><img src="https://img.shields.io/badge/License-MIT-white?style=for-the-badge" alt="License" /></a>
  </p>
</div>

---

## Overview

**Sovereign Predict** is a decentralized **Prediction Market** and **Attention Market** protocol built on **Solana** as part of **The Sovereign Protocol** ecosystem. 

It transforms real-world event probabilities and viral social momentum into liquid, tradable on-chain assets—enabling sub-second execution, micro-fee participation (`<$0.001`), and seamless social trading via **Solana Actions & Blinks**.

---

## Core Dual-Engine Architecture

### 1. Binary Prediction Markets (`YES / NO` Shares)
* **Real-World Truth Discovery:** Trade event outcomes across Crypto & DeFi, AI Agents, Tech Launches, Sports, and Macro trends.
* **Automated Liquidity (LMSR):** Share prices dynamically range between **$0.01 and $0.99** based on real-time market demand, reflecting implied probability (`1% – 99%`).
* **Instant Settlement:** Winning shares redeem for **$1.00 USDC/SOL** upon decentralized oracle verification.

### 2. Attention Markets (`0–100` Momentum Indices)
* **Monetize Virality:** Go **Long** or **Short** on the attention velocity and narrative momentum of trending topics, keywords, and emerging ecosystems before they hit mainstream saturation.
* **Real-Time Telemetry:** Powered by multi-source social velocity scoring and on-chain engagement metrics.

### 3. Native Solana Blinks Integration
* Execute trades directly inside X (Twitter) feeds and Discord channels without leaving your social timeline.

---

## Official Solana Crowdfund & Treasury

Sovereign Predict is community-funded to remain independent, transparent, and aligned with early adopters.

* **Official Crowdfund Treasury Address (Solana):**
  ```text
  FiS6qMJDStCdmYFA1cAJLyJzyktkknDNLx62sAfNgLLT
  ```
* **Verify On-Chain:** [View Treasury on Solscan](https://solscan.io/account/FiS6qMJDStCdmYFA1cAJLyJzyktkknDNLx62sAfNgLLT)

### Tiered Crowdfund Milestones

| Milestone Tier | Target | Deliverable Unlocked |
| :--- | :---: | :--- |
| **Tier 1 — Genesis Goal** | **250 SOL** | Activates **Mainnet Beta** launch with initial seed liquidity and curated community markets. |
| **Tier 2 — Liquidity Expansion** | **500 SOL** | Deepens protocol seed liquidity pools and rolls out **Solana Blinks** social trading integrations. |
| **Tier 3 — Full Audit & Scale** | **1,000+ SOL** | Funds full third-party **smart contract security audit** and unlocks **permissionless market creation**. |

### Use of Funds Breakdown
* **45% — Core Protocol & Security Audits:** Anchor/Rust smart contract development, LMSR vault architecture, and third-party security audits.
* **25% — Seed Liquidity Pools:** Ensuring tight spreads and smooth order execution on Day 1.
* **20% — Community & Solana Blinks:** Early adopter incentives, creator grants, and social trading integrations.
* **10% — RPC & Oracle Infrastructure:** High-throughput RPC nodes and decentralized data feeds.

### Early Backer Perks & Tiers

| Contribution Tier | Role Title | Protocol Benefits |
| :--- | :--- | :--- |
| **0.5 – 4.9 SOL** | **Early Scout** | **0% Trading Fees** (3 months) + **1.5x Points Multiplier** + Genesis Supporter Badge. |
| **5.0 – 24.9 SOL** | **Market Architect** | **0% Trading Fees** (12 months) + **2.5x Points Multiplier** + Early Market Creation Rights + VIP Access to **TSP Screener**. |
| **25.0+ SOL** | **Sovereign Founding Backer** | **Lifetime 0% Trading Fees** + **4.0x Points Multiplier** + Protocol Fee Revenue Share (`SOL`) + Direct Strategy Access. |

---

## Milestone-Driven Roadmap

Development scales organically upon hitting crowdfund milestones—ensuring realistic delivery without rigid calendar bottlenecks:

1. **Phase 01 — Community & Devnet Sandbox *(Active Now)***
   * Launch of interactive MVP & simulated trading terminal on Solana Devnet, Phantom/Solflare wallet integration, and community crowdfund campaign.
2. **Phase 02 — Core Protocol & Security Audit *(Upon Funding Goal)***
   * Full Anchor/Rust smart contract engineering, LMSR vault implementation, third-party security audit, and decentralized oracle integration.
3. **Phase 03 — Mainnet Beta & Solana Blinks *(Post-Audit)***
   * Mainnet deployment seeded with initial liquidity, native Solana Actions & Blinks for 1-click X trading, and early backer fee-rebate activation.
4. **Phase 04 — Permissionless Scale *(Ecosystem Growth)***
   * Permissionless community market creation, decentralized LP yield incentives, and institutional Attention Telemetry APIs.

---

## Project Structure

```text
repo/sovereign-predict/
├── public/
│   ├── docs/
│   │   ├── Sovereign_Predict_Pitch_Deck-v2.pdf
│   │   └── Sovereign_Predict_Whitepaper_v2.pdf
│   └── images/
│       ├── logo-square.png
│       ├── logo-icon.png
│       ├── hero-cards.png
│       ├── bg-hex-grid.png
│       ├── attention-banner.png
│       ├── category-icons.png
│       └── crowdfund-card.png
├── src/
│   └── app/               # Next.js App Router, MVP Terminal & Crowdfund UI
├── package.json           # Standalone monorepo dependencies
└── README.md
```

---

## Local Development & Vercel Deployment

### 1. Run Locally
```bash
# Navigate to the standalone project directory
cd repo/sovereign-predict

# Install dependencies
npm install

# Start the development server
npm run dev
```
Open `http://localhost:3000` in your browser to view the application.

### 2. Deploy Standalone on Vercel (Monorepo Setup)
1. Import the `the-sovereign-protocol` GitHub repository into **Vercel**.
2. Set the **Root Directory** to `repo/sovereign-predict`.
3. *(Optional)* Add `NEXT_PUBLIC_SOLANA_RPC_URL` in Environment Variables (e.g., Helius or QuickNode RPC) for faster on-chain crowdfund balance tracking.
4. Click **Deploy**.

---

## Documentation & Resources

* **Technical Whitepaper (v1.0):** [`Sovereign_Predict_Whitepaper_v2.pdf`](./public/docs/Sovereign_Predict_Whitepaper_v2.pdf)
* **Investor & Community Pitch Deck:** [`Sovereign_Predict_Pitch_Deck-v2.pdf`](./public/docs/Sovereign_Predict_Pitch_Deck-v2.pdf)

---

## License

This project is open-source under the **MIT License**. Built as part of **The Sovereign Protocol** suite.
