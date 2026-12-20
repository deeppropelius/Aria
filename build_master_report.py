# -*- coding: utf-8 -*-
"""
build_master_report.py
Master compiler script that stitches together all report builder modules,
embeds all 15 actual screenshot figures, applies CVM University & GCET
formatting standards, and produces the complete 40+ page Word (.docx) document.
"""

import os
import sys
import shutil
import docx
from docx.shared import Inches, Pt, RGBColor

# Import report modules
from report_builder.helpers import (
    format_doc_styles, add_header_footer
)
from report_builder.front_matter import build_front_matter
from report_builder.ch1_intro import build_chapter_1
from report_builder.ch2_company import build_chapter_2
from report_builder.ch3_technologies import build_chapter_3
from report_builder.ch4_requirements import build_chapter_4
from report_builder.ch5_design import build_chapter_5
from report_builder.ch6_implementation import build_chapter_6
from report_builder.ch7_testing import build_chapter_7
from report_builder.ch8_sequence_future import build_chapter_8
from report_builder.ch9_conclusion import build_chapter_9
from report_builder.appendices import (
    build_references, build_appendix_a, build_appendix_b, build_appendix_c
)

def main():
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(encoding='utf-8')
    print("======================================================================")
    print("ARIA PROJECT REPORT BUILDER - GCET / CVM UNIVERSITY / BRAINYBEAM")
    print("======================================================================")
    
    base_dir = os.path.dirname(os.path.abspath(__file__))
    screenshots_dir = os.path.join(base_dir, "Screenshots")
    output_docx_root = os.path.join(base_dir, "Aria_Project_Report_Ajinkya_Brahmane.docx")
    output_docx_folder = os.path.join(base_dir, "docx", "Aria_Project_Report_Ajinkya_Brahmane.docx")
    
    print(f"[*] Base Workspace : {base_dir}")
    print(f"[*] Screenshots Dir: {screenshots_dir}")
    
    # Initialize Document
    doc = docx.Document()
    format_doc_styles(doc)
    add_header_footer(
        doc,
        enrollment_no="12302130501071",
        university="The Charutar Vidya Mandal (CVM) University",
        college="G H Patel College of Engineering & Technology"
    )
    
    print("[1/13] Building Front Matter (Title, Certificates, Acknowledgement, Abstract, TOC, Lists)...")
    build_front_matter(doc)
    
    print("[2/13] Building Chapter 1: Introduction...")
    build_chapter_1(doc)
    
    print("[3/13] Building Chapter 2: Company & Industrial Internship Context (BrainlyBeam)...")
    build_chapter_2(doc)
    
    print("[4/13] Building Chapter 3: Technologies Used...")
    build_chapter_3(doc)
    
    print("[5/13] Building Chapter 4: Requirements and Proposed Work...")
    build_chapter_4(doc)
    
    diagrams_dir = os.path.join(base_dir, "diagrams")
    print(f"[*] Diagrams Dir   : {diagrams_dir}")
    
    print("[6/13] Building Chapter 5: System Design and Architecture...")
    build_chapter_5(doc, diagrams_dir)
    
    print("[7/13] Building Chapter 6: Implementation, Screenshots & Output Analysis (15 Figures)...")
    build_chapter_6(doc, screenshots_dir)
    
    print("[8/13] Building Chapter 7: Testing, Verification and Performance Evaluation...")
    build_chapter_7(doc)
    
    print("[9/13] Building Chapter 8: Development Sequence, Challenges and Future Work...")
    build_chapter_8(doc)
    
    print("[10/13] Building Chapter 9: Conclusion...")
    build_chapter_9(doc)
    
    print("[11/13] Building References (IEEE Format)...")
    build_references(doc)
    
    print("[12/13] Building Appendix A: Representative Algorithms & Core Logic...")
    build_appendix_a(doc)
    
    print("[13/13] Building Appendix B & C: Protocols & System Inventory...")
    build_appendix_b(doc)
    build_appendix_c(doc)
    
    # Save the master document
    print(f"\n[*] Saving master document to: {output_docx_root} ...")
    doc.save(output_docx_root)
    
    # Copy to docx folder
    os.makedirs(os.path.dirname(output_docx_folder), exist_ok=True)
    shutil.copyfile(output_docx_root, output_docx_folder)
    print(f"[*] Copied report to: {output_docx_folder}")
    
    # Analyze metrics
    total_paragraphs = len(doc.paragraphs)
    total_tables = len(doc.tables)
    total_words = sum(len(p.text.split()) for p in doc.paragraphs)
    for t in doc.tables:
        for row in t.rows:
            for cell in row.cells:
                total_words += len(cell.text.split())
                
    file_size_mb = os.path.getsize(output_docx_root) / (1024 * 1024)
    
    print("\n" + "=" * 70)
    print("COMPILATION COMPLETE - SUMMARY METRICS:")
    print("=" * 70)
    print(f"  • Total Words (Prose & Tables): {total_words:,}")
    print(f"  • Total Paragraphs            : {total_paragraphs}")
    print(f"  • Total Structured Tables     : {total_tables}")
    print(f"  • Figures Embedded            : 15 High-Resolution Screenshots")
    print(f"  • Final Binary Size           : {file_size_mb:.2f} MB")
    print(f"  • Output File 1               : {output_docx_root}")
    print(f"  • Output File 2               : {output_docx_folder}")
    print("=" * 70)

if __name__ == "__main__":
    main()
