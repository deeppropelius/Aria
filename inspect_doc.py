import docx
import win32com.client as win32

doc_docx = docx.Document(r"C:\Users\AJINKYA\Desktop\aria\Aria_Project_Report_Ajinkya_Brahmane.docx")
print("Total paragraphs:", len(doc_docx.paragraphs))
print("Total tables:", len(doc_docx.tables))

for i, p in enumerate(doc_docx.paragraphs):
    # check for page breaks
    has_break = False
    for r in p.runs:
        if "w:type=\"page\"" in r._r.xml:
            has_break = True
    if has_break or p.text.startswith("CHAPTER") or p.text.startswith("REFERENCES") or p.text.startswith("APPENDIX") or p.text.startswith("TABLE OF CONTENTS") or p.text.startswith("LIST OF"):
        print(f"P{i:03d} (break={has_break}): {p.text[:65]}")

word = win32.Dispatch("Word.Application")
word.Visible = False
doc = word.Documents.Open(r"C:\Users\AJINKYA\Desktop\aria\Aria_Project_Report_Ajinkya_Brahmane.docx")
print("\nExact Word Page Count:", doc.ComputeStatistics(2))
doc.Close(False)
word.Quit()
