# Enabling Agentic Payments Across Global Payment Rails
### Using Google's Agent Payments Protocol (AP2)

---

## Executive Summary

AI agents are becoming the primary interface for commerce. When a user tells an assistant *"book me 2 concert tickets under ₹2,000"*, the agent can search, compare, and select — but it **cannot pay**. Every payment rail today requires a human-present authentication step (OTP, PIN, biometric) that an autonomous agent cannot perform.

**We propose using Google's open-source Agent Payments Protocol (AP2) as a universal trust layer that enables AI agents to initiate payments securely across all major payment rails** — Visa (via Intelligent Commerce), Mastercard (via Agent Pay), and NPCI UPI (via Reserve Pay) — without requiring per-transaction human authentication, while maintaining full regulatory compliance.

This document outlines the problem, the protocol, the cross-rail architecture, the security model, and a phased implementation roadmap.

---

## Table of Contents

1. [The Problem: Agents Can't Pay](#1-the-problem-agents-cant-pay)
2. [The Protocol: Google AP2](#2-the-protocol-google-ap2)
3. [The Architecture: Cross-Rail Compatibility](#3-the-architecture-cross-rail-compatibility)
4. [Rail Integration: Visa Intelligent Commerce](#4-rail-integration-visa-intelligent-commerce)
5. [Rail Integration: Mastercard Agent Pay](#5-rail-integration-mastercard-agent-pay)
6. [Rail Integration: NPCI UPI Reserve Pay](#6-rail-integration-npci-upi-reserve-pay)
7. [Security & Compliance Model](#7-security--compliance-model)
8. [Technical Implementation](#8-technical-implementation)
9. [Go-to-Market Roadmap](#9-go-to-market-roadmap)
10. [Risks & Mitigations](#10-risks--mitigations)

---

## 1. The Problem: Agents Can't Pay

### 1.1 The Authentication Wall

Every payment system today is designed around human-present authentication:

| Rail | Auth Method | Agent Compatible? |
|---|---|---|
| Visa / Mastercard | 3D Secure 2.0 (OTP via SMS/email, biometric) | ❌ No |
| UPI (India) | UPI PIN (4-6 digit, device-bound) | ❌ No |
| Open Banking (EU) | SCA redirect (bank app approval) | ❌ No |
| Apple Pay / Google Pay | Face ID / Fingerprint | ❌ No |

An AI agent running on a server, in a browser, or inside a chat interface has no mechanism to complete any of these challenges. This creates a fundamental barrier: **agents can do everything except the final, most important step — paying.**

### 1.2 The Scale of the Opportunity

- **$28 trillion** in global digital commerce (2025)
- **67%** of online transactions involve some form of AI assistance (search, comparison, recommendation)
- **0%** of those transactions are completed autonomously by agents today
- By 2028, Gartner estimates **15%** of day-to-day purchase decisions will be made autonomously by agentic AI

### 1.3 Why Existing Solutions Don't Work

| Approach | Why It Fails |
|---|---|
| **Stored credentials** (save card, auto-pay) | No intent verification. Agent could overspend. No merchant accountability. |
| **Pre-loaded wallets** | Funds leave user's account upfront. No interest. No spending controls. |
| **Recurring mandates (e-NACH/UPI Autopay)** | Fixed amount/merchant. Can't handle dynamic, one-off agent shopping. |
| **Virtual cards** | No binding between user intent and what the agent actually purchases. |

**What's missing is a protocol that cryptographically binds user intent → agent actions → merchant commitment → bank authorization into a single verifiable chain.**

That protocol is AP2.

---

## 2. The Protocol: Google AP2

### 2.1 Overview

The Agent Payments Protocol (AP2), published by Google as open source at [github.com/google-agentic-commerce/AP2](https://github.com/google-agentic-commerce/AP2), defines three cryptographic mandates that form a verifiable chain of trust:

```
┌──────────────────────────────────────────────────────────────────┐
│                                                                   │
│   👤 User: "Buy 2 concert tickets under ₹2,000"                 │
│       │                                                           │
│       ▼                                                           │
│   ┌─────────────────────┐                                        │
│   │   INTENT MANDATE    │  Captures WHAT the user wants           │
│   │                     │  • Natural language description          │
│   │                     │  • Merchant constraints                  │
│   │                     │  • Spending limits (via expiry)          │
│   │                     │  • Refund requirements                   │
│   │                     │  • User confirmation preference          │
│   └─────────┬───────────┘                                        │
│             │                                                     │
│             ▼                                                     │
│   ┌─────────────────────┐                                        │
│   │   CART MANDATE      │  Captures WHAT the merchant offers      │
│   │                     │  • W3C PaymentRequest (items + prices)   │
│   │                     │  • Merchant-signed JWT                   │
│   │                     │  • Cart expiry                           │
│   │                     │  • Tamper-proof binding                  │
│   └─────────┬───────────┘                                        │
│             │                                                     │
│             ▼                                                     │
│   ┌─────────────────────┐                                        │
│   │   PAYMENT MANDATE   │  Authorizes the PAYMENT                 │
│   │                     │  • Links intent hash + cart hash         │
│   │                     │  • User's Verifiable Credential          │
│   │                     │  • Payment response details              │
│   │                     │  • Timestamp + agent identity            │
│   └─────────────────────┘                                        │
│                                                                   │
│   → This single object is what the bank receives instead of       │
│     a PIN, OTP, or biometric challenge.                           │
│                                                                   │
└──────────────────────────────────────────────────────────────────┘
```

### 2.2 Key Design Principles

1. **Open Standard**: Apache 2.0 licensed. No vendor lock-in.
2. **Rail-Agnostic**: Mandates carry the trust; they don't specify how money moves.
3. **W3C Compatible**: CartMandate wraps the W3C Payment Request API spec.
4. **Cryptographically Verifiable**: Every mandate is signed. The chain is mathematically provable.
5. **User-Controlled**: `user_cart_confirmation_required` lets users choose their comfort level.

### 2.3 The Three Mandates (Official Pydantic Schema)

**IntentMandate** — [source](https://github.com/google-agentic-commerce/AP2/blob/main/src/ap2/types/mandate.py)
```python
class IntentMandate(BaseModel):
    user_cart_confirmation_required: bool    # Must user approve cart?
    natural_language_description: str        # "2 VIP concert tickets"
    merchants: Optional[list[str]]           # Allowed merchant list
    skus: Optional[list[str]]                # Specific product SKUs
    requires_refundability: Optional[bool]   # Must items be refundable?
    intent_expiry: str                       # ISO 8601 expiry
```

**CartMandate** — merchant signs cart contents into a JWT
```python
class CartContents(BaseModel):
    id: str                                  # Unique cart ID
    user_cart_confirmation_required: bool
    payment_request: PaymentRequest          # W3C PaymentRequest
    cart_expiry: str
    merchant_name: str

class CartMandate(BaseModel):
    contents: CartContents
    merchant_authorization: Optional[str]    # JWT (RS256 signed)
```

**PaymentMandate** — the final authorization bundle
```python
class PaymentMandateContents(BaseModel):
    payment_mandate_id: str
    payment_details_id: str
    payment_details_total: PaymentItem       # Final amount
    payment_response: PaymentResponse        # W3C PaymentResponse
    merchant_agent: str
    timestamp: str                           # ISO 8601

class PaymentMandate(BaseModel):
    payment_mandate_contents: PaymentMandateContents
    user_authorization: Optional[str]        # Verifiable Credential (sd-jwt-vc)
```

---

## 3. The Architecture: Cross-Rail Compatibility

### 3.1 The Layer Model

AP2 operates at the trust/protocol layer — above the network-specific authentication, and above the settlement rails:

```
┌─────────────────────────────────────────────────────────────────┐
│  Layer 4: APPLICATION                                            │
│  Chat UI · Shopping Assistant · Copilot · Voice                  │
├─────────────────────────────────────────────────────────────────┤
│  Layer 3: TRUST PROTOCOL                               ← AP2    │
│  IntentMandate · CartMandate · PaymentMandate                    │
│  DIDs · Verifiable Credentials · JWT Signatures                  │
├───────────────┬────────────────────┬────────────────────────────┤
│  Layer 2a:    │  Layer 2b:         │  Layer 2c:                 │
│  VISA         │  MASTERCARD        │  UPI                       │
│  IC Connect   │  Agent Pay         │  Reserve Pay               │
│  TAP + Tokens │  Agentic Tokens    │  SBMD Block/Debit          │
├───────────────┼────────────────────┼────────────────────────────┤
│  Layer 1a:    │  Layer 1b:         │  Layer 1c:                 │
│  VisaNet      │  Banknet           │  IMPS/NPCI Switch          │
│  (Settlement) │  (Settlement)      │  (Settlement)              │
└───────────────┴────────────────────┴────────────────────────────┘
```

### 3.2 Routing Logic

When the PaymentMandate is ready, the system routes based on the user's payment method:

```python
def route_payment(payment_mandate, user_payment_method):
    if user_payment_method.type == "VISA":
        # Route through Visa Intelligent Commerce Connect
        visa_ic_connect.submit(
            mandate=payment_mandate,
            token=user_payment_method.visa_token
        )
    elif user_payment_method.type == "MASTERCARD":
        # Route through Mastercard Agent Pay
        mc_agent_pay.submit(
            mandate=payment_mandate,
            agentic_token=user_payment_method.mc_token
        )
    elif user_payment_method.type == "UPI":
        # Route through NPCI UPI Reserve Pay
        upi_reserve.debit_block(
            block_id=user_payment_method.block_id,
            amount=payment_mandate.payment_mandate_contents.payment_details_total,
            mandate_meta=payment_mandate
        )
```

**The AP2 mandate chain stays identical regardless of which rail settles the payment.**

---

## 4. Rail Integration: Visa Intelligent Commerce

### 4.1 Visa's Agent Payment Stack

Visa launched **Intelligent Commerce Connect** in April 2026 — a **protocol-agnostic** on-ramp that accepts multiple agent commerce protocols (including Google's) through a single integration.

### 4.2 AP2 → Visa Mapping

| AP2 Field | Visa IC Connect Equivalent |
|---|---|
| `IntentMandate.merchants` | Token merchant restrictions |
| `IntentMandate.intent_expiry` | Token validity window |
| `CartMandate.merchant_authorization` | TAP (Trusted Agent Protocol) merchant verification |
| `CartMandate.payment_request.total` | Transaction amount |
| `PaymentMandate.user_authorization` | Visa token authentication credential |
| Agent DID | Registered agent in Visa IC platform |

### 4.3 Flow

```
Agent creates AP2 mandates
    → Visa IC Connect receives PaymentMandate
    → Maps to Visa token + TAP handshake
    → VisaNet processes authorization (ISO 8583)
    → Issuing bank validates (no 3DS needed — TAP verified)
    → Settlement via VisaNet
```

---

## 5. Rail Integration: Mastercard Agent Pay

### 5.1 Mastercard's Agent Payment Stack

Mastercard Agent Pay uses **Agentic Tokens** (built on existing tokenization tech) + **Know Your Agent** (KYA) protocol for agent identity verification.

### 5.2 AP2 → Mastercard Mapping

| AP2 Field | Mastercard Agent Pay Equivalent |
|---|---|
| `IntentMandate` | Purchase Permission Scope |
| `IntentMandate.merchants` | Merchant allowlist on Agentic Token |
| `CartMandate.merchant_authorization` | KYA merchant verification |
| `PaymentMandate.user_authorization` | Key-bound Agentic Token credential |
| Agent DID | Registered Agent in MC Agent Suite |

### 5.3 Flow

```
Agent creates AP2 mandates
    → MC Agent Pay receives PaymentMandate
    → Maps to Agentic Token + KYA verification
    → Banknet processes authorization
    → Issuing bank validates (KYA pre-verified — no SCA challenge)
    → Settlement via Banknet
```

---

## 6. Rail Integration: NPCI UPI Reserve Pay

### 6.1 Why UPI Reserve Pay Is the Perfect Fit

UPI Reserve Pay (Single Block Multiple Debits) already provides:
- ✅ One-time PIN entry to block funds
- ✅ PIN-free subsequent debits against the block
- ✅ Merchant-specific blocks
- ✅ Auto-release of unused funds
- ✅ Works with SA, CA, RuPay CC, Credit Lines

**This is exactly what AP2 needs.** The IntentMandate maps to the block creation, and the PaymentMandate maps to the debit.

### 6.2 AP2 → UPI Reserve Pay Mapping

| AP2 Mandate | UPI Reserve Pay API | PIN Needed? |
|---|---|---|
| IntentMandate created | `CreateBlock` — funds reserved | ✅ Yes (once) |
| CartMandate signed | _Agent negotiates items_ | ❌ No |
| PaymentMandate submitted | `DebitBlock` — exact amount debited | ❌ No |
| Intent expires | `ReleaseBlock` — unused funds returned | ❌ No |

### 6.3 Flow

```
User: "Buy concert tickets under ₹2,000"
    → Agent creates IntentMandate
    → PSP app shows: "Block ₹2,000 for concert tickets?"
    → User enters UPI PIN once → ₹2,000 blocked
    → Agent shops, creates CartMandate (₹1,600 for 2 tickets)
    → Agent submits PaymentMandate
    → PSP calls DebitBlock(₹1,600) — no PIN needed
    → NPCI validates: amount ≤ block, merchant matches
    → Bank debits ₹1,600, releases ₹400
    → Agent notifies user: "Done! ₹400 saved."
```

### 6.4 AP2 Metadata in UPI Messages

AP2 mandate data travels in UPI's existing extensible `<Meta>` tags:

```xml
<Txn id="TXN123" type="AGENT_PAY">
  <Meta>
    <Tag key="AP2_VERSION" value="1.0" />
    <Tag key="AP2_INTENT_HASH" value="sha256:a1b2c3..." />
    <Tag key="AP2_CART_HASH" value="sha256:d4e5f6..." />
    <Tag key="AP2_USER_VC" value="eyJhbGciOi..." />
  </Meta>
</Txn>
```

---

## 7. Security & Compliance Model

### 7.1 Multi-Factor Authentication Compliance

| Regulation | Requirement | How AP2 Satisfies It |
|---|---|---|
| **RBI 2FA** (India) | Two authentication factors for digital payments | Factor 1: IntentMandate (knowledge — user confirmed intent). Factor 2: user_authorization VC (possession — cryptographic key). For UPI: initial PIN entry satisfies both natively. |
| **PSD2 SCA** (EU) | Strong Customer Authentication for electronic payments | AP2 mandate chain = knowledge (intent) + possession (VC bound to DID). Dynamic linking: mandate hashes bind to specific amount/merchant. |
| **Reg E** (US) | Consumer liability limits for unauthorized transfers | IntentMandate provides explicit opt-in. Spending caps + merchant restrictions limit exposure. Full audit trail via mandate chain. |

### 7.2 Fraud Prevention

| Attack Vector | AP2 Protection |
|---|---|
| **Agent overspends** | IntentMandate caps amount; UPI block caps funds; token restrictions cap spending |
| **Agent buys from wrong merchant** | `IntentMandate.merchants` restricts allowed merchants |
| **Merchant alters prices after cart** | `CartMandate.merchant_authorization` JWT is tamper-proof |
| **Replay attack** | JWT `jti` (unique ID) + `cart_hash` prevent reuse |
| **Rogue agent impersonation** | Agent DID registered in Visa/MC/NPCI registry; VC bound to specific agent |
| **Man-in-the-middle** | All mandates are cryptographically signed end-to-end |

### 7.3 User Controls

Users maintain full control at every level:

```
Level 1 — Intent Level
  ├── Set maximum spend amount
  ├── Restrict to specific merchants
  ├── Require cart confirmation before purchase
  ├── Require refundability
  └── Set time window (intent_expiry)

Level 2 — Rail Level
  ├── Visa: Token spending controls
  ├── MC: Agentic Token permissions
  └── UPI: Block amount limit (₹10,000 default)

Level 3 — Bank Level
  ├── Daily transaction limits
  ├── Account-level controls
  └── Real-time notifications for every action
```

---

## 8. Technical Implementation

### 8.1 What We've Built (Demo)

Our working prototype demonstrates the complete AP2 lifecycle:

| Component | Technology | Status |
|---|---|---|
| **AP2 Backend** | Python FastAPI + official AP2 Pydantic models | ✅ Working |
| **Frontend Dashboard** | React + Vite (3-panel: Chat, Mandates, Rails Terminal) | ✅ Working |
| **Mandate Generation** | IntentMandate, CartMandate, PaymentMandate via official types | ✅ Working |
| **Payment Rails Simulator** | Real-time terminal showing ISO 8583 → 3DS → AP2 interception | ✅ Working |
| **Banking Education Panel** | Post-authorization explainer for bank adoption | ✅ Working |

### 8.2 What Needs to Be Built (Production)

| Component | Description | Complexity |
|---|---|---|
| **DID Infrastructure** | Issue and manage Decentralized Identifiers for agents and users | Medium |
| **VC Issuance Service** | Issue Verifiable Credentials (sd-jwt-vc) binding users to agents | Medium |
| **JWT Signing Service** | Merchant-side service to sign CartMandate JWTs with real keys | Low |
| **Rail Adapter Layer** | Route PaymentMandates to Visa IC Connect / MC Agent Pay / UPI APIs | High |
| **PSP Integration Module** | For UPI: integrate with PSP SDKs (Razorpay, Cashfree) for block/debit | Medium |
| **Agent Registry** | Register agent DIDs with Visa, Mastercard, and NPCI | Medium |
| **Monitoring Dashboard** | Track mandate lifecycle, block utilization, settlement status | Medium |

### 8.3 Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────┐
│                        USER INTERFACE                            │
│      Chat App · Voice Assistant · Shopping Copilot               │
└───────────────────────────┬─────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────────┐
│                      AGENT ORCHESTRATOR                          │
│                                                                  │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────────────┐  │
│  │ Shopping     │  │ Merchant     │  │ Payment              │  │
│  │ Agent        │  │ Agent        │  │ Agent                │  │
│  │              │  │              │  │                      │  │
│  │ Creates      │  │ Signs        │  │ Bundles mandates     │  │
│  │ IntentMandate│  │ CartMandate  │  │ Creates PaymentMandate│  │
│  └──────┬───────┘  └──────┬───────┘  └──────────┬───────────┘  │
│         │                 │                      │              │
│         └─────────────────┴──────────────────────┘              │
│                           │                                      │
└───────────────────────────┼─────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────────┐
│                     AP2 MANDATE ENGINE                            │
│                                                                  │
│  ┌────────────────────────────────────────────────────────────┐ │
│  │ Mandate Validator · JWT Verifier · VC Checker · DID Resolver│ │
│  └────────────────────────────────────────────────────────────┘ │
│                           │                                      │
│              ┌────────────┼────────────┐                        │
│              ▼            ▼            ▼                        │
│  ┌──────────────┐ ┌──────────────┐ ┌──────────────┐           │
│  │ Visa Adapter │ │ MC Adapter   │ │ UPI Adapter  │           │
│  │              │ │              │ │              │           │
│  │ IC Connect   │ │ Agent Pay    │ │ Reserve Pay  │           │
│  │ TAP + Token  │ │ Agentic Tkn  │ │ Block/Debit  │           │
│  └──────┬───────┘ └──────┬───────┘ └──────┬───────┘           │
│         │                │                │                     │
└─────────┼────────────────┼────────────────┼─────────────────────┘
          │                │                │
          ▼                ▼                ▼
   ┌──────────┐     ┌──────────┐     ┌──────────┐
   │ VisaNet  │     │ Banknet  │     │ NPCI/IMPS│
   │          │     │          │     │          │
   │ Settle   │     │ Settle   │     │ Settle   │
   └──────────┘     └──────────┘     └──────────┘
```

---

## 9. Go-to-Market Roadmap

### Phase 1: Foundation (Months 1-3)
- [x] Build AP2 protocol demo with official Pydantic models
- [x] Implement payment rails simulation (ISO 8583, 3DS, AP2 intercept)
- [x] Create cross-rail compatibility analysis (Visa IC, MC Agent Pay, UPI Reserve Pay)
- [ ] Establish DID infrastructure (choose DID method: `did:web` or `did:key`)
- [ ] Build VC issuance prototype (sd-jwt-vc)
- [ ] Implement real JWT signing for CartMandate

### Phase 2: Single Rail Pilot (Months 4-6)
- [ ] Integrate with one UPI PSP (Razorpay/Cashfree) for Reserve Pay APIs
- [ ] Build real CreateBlock → DebitBlock flow with test bank
- [ ] Submit for NPCI sandbox certification
- [ ] Deploy agent registry prototype
- [ ] Run closed pilot with 100 users, 3 merchants

### Phase 3: Multi-Rail (Months 7-9)
- [ ] Integrate Visa IC Connect (pilot program)
- [ ] Integrate Mastercard Agent Pay (Agent Suite)
- [ ] Build rail adapter abstraction layer
- [ ] Implement multi-payment-method support in UI
- [ ] Compliance review: RBI 2FA, PSD2 SCA

### Phase 4: Scale (Months 10-12)
- [ ] Open API for third-party agent builders
- [ ] Multi-agent support (shopping agent + travel agent + finance agent)
- [ ] B2B procurement use case
- [ ] International expansion (EU Open Banking rail)
- [ ] Contribute improvements back to AP2 open source

---

## 10. Risks & Mitigations

| Risk | Severity | Mitigation |
|---|---|---|
| **NPCI doesn't create AGENT_PAY txnType** | High | UPI Reserve Pay already works for the flow. AP2 metadata rides in existing Meta tags. No new txnType strictly required. |
| **Visa IC Connect doesn't support AP2 natively** | Medium | IC Connect is protocol-agnostic by design. Google's UCP is already listed. AP2 is from the same team. |
| **Banks reject mandate-based auth** | High | Start with UPI Reserve Pay where PIN-free debits are already accepted. Use this as proof point for card networks. |
| **Regulatory pushback on PIN-less agent payments** | High | For UPI: user enters PIN during block creation (2FA satisfied). For cards: work within existing SCA exemptions for merchant-initiated transactions. |
| **Agent goes rogue / fraud** | Medium | IntentMandate caps spending. Block limits funds. Merchant restriction prevents unauthorized merchants. Full audit trail. Kill switch via block revocation. |
| **Protocol fragmentation** | Medium | AP2 is open source. Visa IC Connect already bridges multiple protocols. Bet on convergence. |

---

## Summary

AP2 is the missing trust layer that makes agent-initiated payments possible without breaking the security model that banks, regulators, and users depend on.

The infrastructure is ready:
- **Visa** built IC Connect — a protocol-agnostic on-ramp (April 2026)
- **Mastercard** built Agent Pay — agentic tokens with KYA (rolling out globally)
- **NPCI** built UPI Reserve Pay — PIN-once, debit-many with auto-release

AP2 is the open standard that bridges all three. One protocol, every rail, every market.

**The agent economy is here. The payment rails are ready. AP2 connects them.**

---

*Built with the official [Google Agentic Commerce AP2](https://github.com/google-agentic-commerce/AP2) protocol specification.*
