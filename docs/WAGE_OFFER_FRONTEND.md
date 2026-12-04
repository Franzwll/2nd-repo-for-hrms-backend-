# Frontend Implementation: Counter-Wage Offer Feature

## Overview
This document describes the frontend implementation of the counter-wage offer feature, which allows HR to send job offers with specified monthly wages, record applicant counter-offers, and negotiate through multiple rounds.

## Changes Made

### 1. API Types (`frontend/src/lib/api.ts`)

#### Added Types
- **`ApiOfferNegotiation`**: Represents a single negotiation round
  ```typescript
  {
    offer_negotiation_id: number;
    round: number;
    amount: number;
    note: string | null;
    status: "Pending" | "Accepted" | "Rejected" | "Withdrawn";
    decided_at: string | null;
    decided_by: string | null;
    decision_note: string | null;
  }
  ```

#### Updated Types
- **`ApiApplicant`**: Added wage-related fields
  - `offer_salary?: number | null` - Monthly wage amount
  - `offer_salary_band?: { min: number; max: number } | null` - Position salary range
  - `offer_negotiations?: ApiOfferNegotiation[]` - Negotiation history

#### Updated API Endpoints
- **`sendOffer`**: Now requires `{ salary: number; details?: string }`
- **`recordCounter`**: New endpoint to record applicant counter-offers
  - `POST /applicants/{id}/offer/counter`
  - Body: `{ amount: number; note?: string }`
- **`decideCounter`**: New endpoint for HR to accept/reject counters
  - `POST /applicants/{id}/offer/counter/{negotiationId}`
  - Body: `{ decision: "accept" | "reject"; note?: string }`

### 2. Data Model (`frontend/src/data/applicants.ts`)

#### Updated `Applicant` Type
Added fields:
- `offerSalary?: number | null`
- `offerSalaryBand?: { min: number; max: number } | null`
- `offerNegotiations?: Array<{...}>`

### 3. Component Updates (`frontend/src/components/modules/ApplicantManagement.tsx`)

#### New State Variables
```typescript
// Wage Offer Dialog
const [sendingOfferFor, setSendingOfferFor] = useState<Applicant | null>(null);
const [offerSalary, setOfferSalary] = useState("");
const [offerDetails, setOfferDetails] = useState("");
const [sendOfferBusy, setSendOfferBusy] = useState(false);

// Counter Offer Recording
const [recordingCounterFor, setRecordingCounterFor] = useState<Applicant | null>(null);
const [counterAmount, setCounterAmount] = useState("");
const [counterNote, setCounterNote] = useState("");
const [recordCounterBusy, setRecordCounterBusy] = useState(false);

// Counter Decision
const [decidingCounterFor, setDecidingCounterFor] = useState<{...} | null>(null);
const [decisionNote, setDecisionNote] = useState("");
const [decideCounterBusy, setDecideCounterBusy] = useState(false);
```

#### Updated Functions

**`openSendOfferDialog(applicant)`**
- Opens the wage offer dialog
- Replaces direct `sendOfferEmail` calls

**`sendOfferEmail(applicant, salary, details?)`**
- Updated to accept salary parameter
- Calls the new API endpoint with wage amount
- Shows salary in success messages and audit logs

**`transformApiApplicant(api)`**
- Maps new wage fields from API response:
  - `offerSalary`
  - `offerSalaryBand`
  - `offerNegotiations`

#### New Dialogs

##### Send Wage Offer Dialog
- Displays salary band for the position (if available)
- Input for monthly wage amount (required)
- Optional additional details textarea
- Validates wage amount > 0
- Sends offer email with wage information

##### Record Counter-Offer Dialog
- Shows current offer amount
- Input for counter-offer amount
- Optional note field
- Records counter as a new negotiation round

##### Decide Counter-Offer Dialog
- Displays counter amount and applicant's note
- Optional decision note
- Two action buttons:
  - **Reject**: Marks counter as rejected
  - **Accept**: Updates the offer wage and marks as accepted

## User Flow

### 1. Sending an Offer
1. HR completes final evaluation and marks candidate as "Recommended for Hire"
2. Instead of immediately sending, the wage dialog opens
3. HR enters:
   - Monthly wage (required, validated against salary band if available)
   - Additional details (optional)
4. Offer email is sent with the specified wage
5. Applicant has 7 days to respond

### 2. Recording a Counter-Offer
1. HR clicks "Record Counter" on an applicant with a pending offer
2. Dialog opens showing current offer
3. HR enters counter amount and optional note
4. Counter is recorded as Round 1 (or next round) with "Pending" status
5. Offer expiry is blocked while counter is pending

### 3. Deciding on a Counter-Offer
1. HR clicks "Decide" on a pending counter-offer
2. Dialog shows counter details
3. HR can:
   - **Accept**: Wage is updated, counter marked accepted, applicant can now accept offer at new wage
   - **Reject**: Counter is marked rejected, applicant can submit another counter or accept original

### 4. Accepting an Offer
- If counters were accepted, the final accepted wage is what moves to new hire/employee records
- Original offer flow (Accept/Decline buttons) remains unchanged

## Negotiation History Display

The wage information is displayed with:
- Current offer amount prominently shown
- Salary band range (if available)
- Negotiation rounds in reverse chronological order
- Each round shows:
  - Round number
  - Status badge (Pending/Accepted/Rejected/Withdrawn)
  - Amount
  - Applicant's note
  - Decision details (who decided, when, decision note)
  - Action button for pending rounds

## Validation

- Wage amount must be numeric and > 0
- Backend validates against salary band (unless user is Admin/Super Admin)
- Out-of-band wages require elevated permissions
- Counter-offers can only be recorded when offer is pending and no counter is pending

## Integration Points

### Where Wage is Displayed
- Applicant profile view (when offer is sent)
- Final evaluation modal (offer banner section)
- Pipeline overview (offer status column)

### Where Buttons Appear
- **Send Offer**: After final evaluation "Passed" decision
- **Record Counter**: On applicant profile when offer is pending and no pending counter exists
- **Decide Counter**: On each pending negotiation round

## Error Handling

- API errors show toast notifications with error messages
- Validation prevents submission of invalid data
- Busy states disable buttons during API calls
- Success messages confirm actions

## Audit Trail

All wage-related actions are logged:
- Offer sent with wage amount
- Counter-offers recorded
- Counter decisions (accept/reject)
- Shows in audit log with full context

## Next Steps / Enhancement Opportunities

1. **Wage Display Component**: Extract the wage display into a reusable component for use in:
   - Applicant profile
   - Final evaluation modal
   - New hire profile
   - Employee profile

2. **New Hire Integration**: Show wage on new hire profiles
   - Display monthly wage from `new_hires.offer_salary`
   - Show it flows to employee record

3. **Employee Profile**: Display wage on employee profiles
   - Show `employees.monthly_rate`
   - Indicate source (from offer)

4. **Validation Enhancements**:
   - Show real-time validation if wage is out of band
   - Warn before submitting out-of-band amounts
   - Display permission requirements

5. **Negotiation Analytics**:
   - Track average number of rounds
   - Show typical counter percentages
   - Display acceptance rates by position

## Testing

To test the feature:

1. **TypeScript Compilation**: `npm run build` or `npx tsc --noEmit`
2. **Linting**: `npm run lint`
3. **Manual Testing**:
   - Complete a final evaluation
   - Verify wage dialog opens
   - Enter wage and send offer
   - Record a counter-offer
   - Accept/reject counter
   - Verify wage flows to new hire and employee

## Files Modified

- `frontend/src/lib/api.ts` - API types and endpoints
- `frontend/src/data/applicants.ts` - Applicant data model
- `frontend/src/components/modules/ApplicantManagement.tsx` - Main component with dialogs and logic

## Backend Dependencies

This frontend implementation depends on the following backend endpoints:
- `POST /api/v1/applicants/{id}/offer` - Send offer with salary
- `POST /api/v1/applicants/{id}/offer/counter` - Record counter-offer
- `POST /api/v1/applicants/{id}/offer/counter/{negotiationId}` - Decide on counter

The backend implementation is complete with 42 passing tests covering all wage functionality.
