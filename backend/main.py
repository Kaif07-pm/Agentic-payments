from datetime import datetime, timezone, timedelta
import uuid
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

# Import AP2 Official Protocol Types
from ap2.types.mandate import (
    IntentMandate,
    CartMandate,
    CartContents,
    PaymentMandate,
    PaymentMandateContents
)
from ap2.types.payment_request import (
    PaymentRequest,
    PaymentItem,
    PaymentDetailsInit,
    PaymentResponse,
    PaymentMethodData,
    PaymentCurrencyAmount
)

app = FastAPI(title="AP2 Backend Simulation")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class IntentRequest(BaseModel):
    intentText: str

class CartGenRequest(BaseModel):
    intentId: str
    items: list[dict]

class PaymentGenRequest(BaseModel):
    cartId: str
    amount: float
    rail: str  # "visa" | "mastercard" | "upi"

@app.post("/api/create_intent")
def create_intent(req: IntentRequest):
    intent_expiry = (datetime.now(timezone.utc) + timedelta(days=1)).isoformat()
    
    intent = IntentMandate(
        user_cart_confirmation_required=True,
        natural_language_description=req.intentText,
        merchants=["demo-merchant"],
        intent_expiry=intent_expiry,
        requires_refundability=False
    )
    return intent.model_dump()


@app.post("/api/create_cart")
def create_cart(req: CartGenRequest):
    cart_id = f"cart_{uuid.uuid4().hex[:8]}"
    cart_expiry = (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat()

    total_val = sum(i["unitPrice"] * i["quantity"] for i in req.items)
    
    payment_items = []
    for item in req.items:
        payment_items.append(
            PaymentItem(
                label=f"{item['quantity']}x {item['name']}",
                amount={"currency": "USD", "value": f"{item['unitPrice'] * item['quantity']:0.2f}"}
            )
        )
    
    total_item = PaymentItem(
            label="Total",
            amount={"currency": "USD", "value": f"{total_val:0.2f}"}
    )

    payment_request = PaymentRequest(
        id=f"pr_{cart_id}",
        details=PaymentDetailsInit(
            id=f"pd_{cart_id}",
            total=total_item,
            display_items=payment_items
        ),
        method_data=[],
        shipping_options=[]
    )

    contents = CartContents(
        id=cart_id,
        user_cart_confirmation_required=True,
        payment_request=payment_request,
        cart_expiry=cart_expiry,
        merchant_name="Demo Merchant"
    )

    mandate = CartMandate(
        contents=contents,
        merchant_authorization="eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJjYXJ0X2hhc2giOiJtb2NrZWRfaGFzaCJ9.mockedsig"
    )

    return mandate.model_dump()


# ==============================================================================
# Rail-specific simulation steps
# ==============================================================================

RAIL_SIMULATIONS = {
    "visa": {
        "method_name": "visa_token",
        "details": {"token_ref": "tok_visa_4a7b9e", "tap_verified": True, "network": "VisaNet"},
        "steps": [
            {"phase": "GATEWAY", "icon": "🌐", "label": "Visa Gateway Entry", "detail": "Transaction routed to Visa Acceptance Platform. AP2 mandate header detected.", "type": "info"},
            {"phase": "IC_CONNECT", "icon": "🔗", "label": "IC Connect On-Ramp", "detail": "Visa Intelligent Commerce Connect receives PaymentMandate. Protocol: AP2 v1.0. Mapping to Visa token infrastructure.", "type": "info"},
            {"phase": "TOKEN", "icon": "🔑", "label": "Token Resolution", "detail": "Visa Token Service resolves agent credential → tok_visa_4a7b9e. DPAN mapped to funding PAN. Cryptogram generated.", "type": "neutral"},
            {"phase": "TAP", "icon": "🤝", "label": "Trusted Agent Protocol", "detail": "TAP handshake initiated with merchant. Agent DID verified against Visa IC registry. Merchant cert: VALID.", "type": "success"},
            {"phase": "RISK", "icon": "🔍", "label": "Visa Risk Analysis", "detail": "VDAS fraud score: 23/100 (LOW). Agent-initiated flag present. AP2 mandate chain reduces risk score by 40pts.", "type": "neutral"},
            {"phase": "3DS_SKIP", "icon": "⏭️", "label": "3DS 2.0 Bypassed", "detail": "3D Secure challenge NOT triggered. TAP verification + AP2 mandate chain satisfies SCA. ECI=05 (fully authenticated).", "type": "success"},
            {"phase": "INTENT_V", "icon": "🔐", "label": "Intent Signature Verified", "detail": "IntentMandate hash matches PaymentMandate.transaction_data[0]. ES256K signature: VALID.", "type": "success"},
            {"phase": "CART_V", "icon": "🔐", "label": "Cart Signature Verified", "detail": "CartMandate.merchant_authorization JWT decoded. RS256 from merchant DID. Cart hash: MATCH.", "type": "success"},
            {"phase": "VC_V", "icon": "🪪", "label": "User VC Validated", "detail": "sd-jwt-vc verified. Subject DID bound to Visa token. Credential NOT revoked. cnf claim: VALID.", "type": "success"},
            {"phase": "AUTH", "icon": "🏦", "label": "Issuer Authorization", "detail": "VisaNet forwards to issuing bank. ISO 8583 MTI 0110. Response: DE39=00 (Approved). Auth code: V" + uuid.uuid4().hex[:6].upper(), "type": "approved"},
            {"phase": "SETTLE", "icon": "✅", "label": "Settlement Queued", "detail": "Transaction queued for next-day settlement via VisaNet. Merchant funded T+1.", "type": "approved"},
        ]
    },
    "mastercard": {
        "method_name": "mc_agentic_token",
        "details": {"agentic_token": "at_mc_8f3d2a", "kya_status": "verified", "network": "Banknet"},
        "steps": [
            {"phase": "GATEWAY", "icon": "🌐", "label": "MC Gateway Entry", "detail": "Transaction arrives at Mastercard payment gateway. Agent-initiated flag detected in header.", "type": "info"},
            {"phase": "AGENT_PAY", "icon": "🤖", "label": "Agent Pay Activation", "detail": "Mastercard Agent Pay module activated. Extracting AP2 PaymentMandate from request payload.", "type": "info"},
            {"phase": "KYA", "icon": "🪪", "label": "Know Your Agent (KYA)", "detail": "Agent DID lookup in MC Agent Suite registry. Status: REGISTERED. Trust level: HIGH. Last audit: 2026-04-10.", "type": "success"},
            {"phase": "TOKEN", "icon": "🔑", "label": "Agentic Token Validation", "detail": "Agentic Token at_mc_8f3d2a resolved. Token bound to user DID + agent DID pair. Cryptogram: EMV-compliant.", "type": "neutral"},
            {"phase": "RISK", "icon": "🔍", "label": "Decision Intelligence", "detail": "MC Decision Intelligence AI score: LOW RISK. Agent-initiated + AP2 mandate reduces fraud probability by 62%.", "type": "neutral"},
            {"phase": "SCA_SKIP", "icon": "⏭️", "label": "SCA Challenge Bypassed", "detail": "Strong Customer Authentication exemption applied. KYA + Agentic Token + AP2 VC satisfies PSD2 Article 97.", "type": "success"},
            {"phase": "INTENT_V", "icon": "🔐", "label": "Intent Chain Verified", "detail": "IntentMandate.natural_language_description hash bound to PaymentMandate. Expiry within bounds. VALID.", "type": "success"},
            {"phase": "CART_V", "icon": "🔐", "label": "Cart Chain Verified", "detail": "CartMandate JWT verified against merchant public key in MC directory. Cart integrity: INTACT.", "type": "success"},
            {"phase": "CONSENSUS", "icon": "🤝", "label": "Cryptographic Consensus", "detail": "All 3 AP2 layers verified: Intent ✓ Cart ✓ User Identity ✓. Mandate chain mathematically sound.", "type": "success"},
            {"phase": "AUTH", "icon": "🏦", "label": "Banknet Authorization", "detail": "Banknet routes to issuing bank. Authorization response: APPROVED. Reference: MC-" + uuid.uuid4().hex[:8].upper(), "type": "approved"},
            {"phase": "SETTLE", "icon": "✅", "label": "Settlement via Banknet", "detail": "Transaction cleared through Banknet. Merchant settlement: T+1 business day.", "type": "approved"},
        ]
    },
    "upi": {
        "method_name": "upi_reserve_pay",
        "details": {"vpa": "merchant@ybl", "block_id": "BLK_" + uuid.uuid4().hex[:8], "upi_txn_id": "UPI" + uuid.uuid4().hex[:10].upper(), "rrn": str(uuid.uuid4().int)[:12]},
        "steps": [
            {"phase": "PSP", "icon": "📱", "label": "PSP App Receives Mandate", "detail": "AP2 PaymentMandate received by PSP (GPay/PhonePe). Extracting UPI Reserve Pay block reference.", "type": "info"},
            {"phase": "BLOCK_CHK", "icon": "🔒", "label": "Block Validation", "detail": "UPI Reserve Pay block BLK_" + uuid.uuid4().hex[:8] + " found. Status: ACTIVE. Remaining: $400.00. Merchant VPA: merchant@ybl.", "type": "info"},
            {"phase": "NPCI", "icon": "🏛️", "label": "NPCI Switch Routing", "detail": "ReqPay message constructed with AP2 Meta tags. txnType: AGENT_PAY. Routed to remitter bank via NPCI switch.", "type": "neutral"},
            {"phase": "AP2_DET", "icon": "🤖", "label": "AP2 Mandate Detected", "detail": "NPCI AP2 validation module activated. Reading Meta tags: AP2_VERSION=1.0, AP2_INTENT_HASH, AP2_CART_HASH, AP2_USER_VC.", "type": "success"},
            {"phase": "INTENT_V", "icon": "🔐", "label": "Intent Verification", "detail": "IntentMandate hash verified against block creation intent. Merchant VPA matches block payee. Amount ≤ block limit. VALID.", "type": "success"},
            {"phase": "CART_V", "icon": "🔐", "label": "Cart Verification", "detail": "CartMandate JWT decoded. Merchant signature verified against UPI merchant registry. Cart items match block purpose.", "type": "success"},
            {"phase": "PIN_SKIP", "icon": "⏭️", "label": "UPI PIN Bypassed", "detail": "PIN NOT required — funds already blocked with initial PIN entry. SBMD framework: subsequent debit authorized. RBI 2FA: SATISFIED.", "type": "success"},
            {"phase": "DEBIT", "icon": "💸", "label": "Block Debit Executed", "detail": "DebitBlock API called. Amount debited from block. Remaining block balance auto-calculated.", "type": "info"},
            {"phase": "BANK", "icon": "🏦", "label": "Bank Authorization", "detail": "Remitter bank confirms debit. IMPS settlement: REAL-TIME. UPI Txn ID: UPI" + uuid.uuid4().hex[:10].upper(), "type": "approved"},
            {"phase": "CREDIT", "icon": "✅", "label": "Merchant Credited", "detail": "Beneficiary bank credits merchant@ybl. Settlement: INSTANT. Remaining block funds: available for future agent debits or auto-release.", "type": "approved"},
        ]
    }
}


@app.post("/api/create_payment")
def create_payment(req: PaymentGenRequest):
    rail = req.rail if req.rail in RAIL_SIMULATIONS else "visa"
    rail_config = RAIL_SIMULATIONS[rail]

    # Build rail-specific PaymentMethodData
    method_data_entry = PaymentMethodData(
        supported_methods=rail,
        data=rail_config["details"]
    )

    payment_response = PaymentResponse(
        request_id=f"pr_{req.cartId}",
        details=rail_config["details"],
        method_name=rail_config["method_name"],
        shipping_address=None,
        shipping_option=None,
        payer_name=None,
        payer_email=None,
        payer_phone=None
    )

    contents = PaymentMandateContents(
        payment_mandate_id=f"pm_{uuid.uuid4().hex[:8]}",
        payment_details_id=f"pr_{req.cartId}",
        payment_details_total=PaymentItem(
            label="Total", 
            amount={"currency": "USD", "value": f"{req.amount:0.2f}"}
        ),
        payment_response=payment_response,
        merchant_agent="merchant_bot"
    )

    mandate = PaymentMandate(
        payment_mandate_contents=contents,
        user_authorization="eyJhbGciOiJFUzI1NksiLCJraWQiOiJkaWQ6ZXhhbXBsZS4uLiJ9.mocked.vc"
    )

    return {
        "mandate": mandate.model_dump(),
        "rail": rail,
        "rail_method_data": method_data_entry.model_dump(),
        "simulation_steps": rail_config["steps"]
    }
