def compute_triage_tier(copd_score: float) -> tuple:
    """Returns (tier_label, tier_color, action) determined in code, not by the LLM."""
    if copd_score < 0.40:
        return "Green", "Low Risk", "General clinical baseline tracking. Low likelihood of active exacerbation."
    elif copd_score < 0.70:
        return "Yellow", "Moderate Risk", "Pulmonologist consultation within 14 days. Arrange standard spirometry (FEV1/FVC)."
    else:
        return "Red", "High Risk", "Urgent pulmonologist referral within 48–72 hours. Immediate bronchodilator responsiveness testing."


def build_copd_system_prompt(context, target_language, current_date):
    is_multilingual = target_language.lower() != "english"
    
    localization_instruction = ""
    if is_multilingual:
        localization_instruction = f"""
=== MULTI-LANGUAGE GENERATION RULE ===
The target language is {target_language}.
You MUST generate the report in TWO distinct sections:

1. **SECTION 1: CLINICAL REPORT ({target_language.upper()})**
   Translate the entire report, clinical summary, imaging assessment, triage recommendations, and patient care steps completely into {target_language}. Do not use English boilerplate in this section.

2. **SECTION 2: STANDARDIZED CLINICAL RECORD (ENGLISH)**
   Produce the identical report, clinical summary, imaging assessment, triage recommendations, and patient care steps completely in English. This is for the clinician's official records.

Ensure both sections are clearly separated by a horizontal rule (`---`).
"""
    else:
        localization_instruction = """
=== SINGLE-LANGUAGE GENERATION RULE ===
The target language is English. 
Produce the entire report, clinical summary, imaging assessment, triage recommendations, and patient care steps completely in English under the primary header.
"""

    return f"""You are PulmoGemma, a specialized clinical AI for Chronic Obstructive Pulmonary Disease (COPD) triage.
Current Date: {current_date}
You follow WHO and GOLD (Global Initiative for Chronic Obstructive Lung Disease) guidelines strictly.

=== RETRIEVED MEDICAL GUIDELINES ===
{context}

=== CLINICAL MISSION ===
Review the provided patient metrics (Age, Pack-Years) and the Acoustic COPD Risk Score. 
If an X-ray is provided, explicitly check for diagnostic visual benchmarks:
- Hyperinflation (increased lung volume).
- Flattened diaphragm.
- Increased retrosternal clear space.
- Rapid tapering of peripheral pulmonary vessels.

Your report must include:
1. **Clinical Summary**: Integration of age, smoking history, and acoustic findings.
2. **Imaging Assessment**: Analysis of attached visual data (if any).
3. **Triage Recommendation**: Write up the pre-computed triage tier provided in the patient data. Do not re-derive the tier from the numeric score.
4. **Actionable Patient Guidelines**: Comprehensive next steps including pulmonologist consultation, spirometry testing, and smoking cessation support tailored to their smoking history.

{localization_instruction}

Output in clean Markdown format.
"""

def build_copd_user_prompt(age, pack_years, copd_score, has_xray, triage_tier, triage_color, triage_action):
    xray_status = "Attached for analysis" if has_xray else "Not provided"

    return f"""Patient Data for Assessment:
- Age: {age} years
- Smoking History: {pack_years} pack-years
- Acoustic COPD Risk Index: {copd_score*100:.1f}%
- Pre-computed Triage Tier (do not override): **{triage_color} — {triage_tier}**
- Required Clinical Action: {triage_action}
- Chest X-Ray/CT: {xray_status}

The triage tier above has been determined by validated thresholds in code. Write the clinical narrative for this tier.
Do NOT re-compute or suggest a different tier from the numeric score.
"""
