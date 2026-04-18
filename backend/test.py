import gemini_analyst
import traceback

try:
    print(gemini_analyst._call_gemini('hello', 'AIzaSyAXMboLBa0-ErbV_15VItqbYygjR2dGN0Q'))
except Exception as e:
    traceback.print_exc()
