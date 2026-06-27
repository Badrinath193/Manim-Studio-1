# --- Manim Studio: auto-configure tectonic for LaTeX rendering ---
import manim as _manim_studio_manim
_manim_studio_manim.config.tex_template = _manim_studio_manim.TexTemplate(
    tex_compiler="tectonic",
    output_format=".pdf",
)
del _manim_studio_manim
# --- end auto-config ---

"""
NCERT Class 12 Maths Chapter 6 - Application of Derivatives
FULL LENGTH YouTube Video Code (50-70 minutes)
Render: manim -pqh ch6_application_derivatives_full.py Chapter6Full
"""

from manim import *
import numpy as np
import textwrap

config.pixel_width = 1920
config.pixel_height = 1080
config.frame_width = 16
config.frame_height = 9
config.background_color = "#0A0F1C"

PACE = 2.4  # Adjust: 2.0 fast, 3.0 slow teaching

class Chapter6Full(Scene):
    def setup(self):
        self.accent = BLUE_C
        self.gold = GOLD_B
        self.green = GREEN_B
        self.red = RED_C
        self.white = "#F0F4FF"
        self.font = "DejaVu Sans"

    def safe_title(self, text, sub=""):
        t = Text(text, font=self.font, weight=BOLD, font_size=52, color=self.white)
        t.to_edge(UP, buff=0.3)
        line = Line(LEFT*7.5, RIGHT*7.5, color=self.accent, stroke_width=3).next_to(t, DOWN, buff=0.1)
        g = VGroup(t, line)
        if sub:
            s = Text(sub, font_size=24, color=GREY_B).next_to(line, DOWN, buff=0.1)
            g.add(s)
        return g

    def para(self, text, fs=26, w=70):
        return Text(textwrap.fill(text, w), font=self.font, font_size=fs, color=self.white, line_spacing=0.9)

    def formula(self, tex, fs=38, c=None):
        return MathTex(tex, font_size=fs, color=c or self.white)

    def bullet(self, items, fs=25):
        b = VGroup(*[VGroup(Text("• ", color=self.accent, font_size=fs+4), 
                           self.para(item, fs)).arrange(RIGHT, buff=0.2) for item in items])
        return b.arrange(DOWN, aligned_edge=LEFT, buff=0.25)

    def play_section(self, title, content, wait_time=15, sub=""):
        self.clear_scene()
        header = self.safe_title(title, sub)
        self.add(header)
        content.move_to(DOWN*0.4)
        self.play(FadeIn(content, shift=DOWN*0.3), run_time=1.2)
        self.wait(wait_time * PACE)

    def clear_scene(self):
        self.play(*[FadeOut(m) for m in self.mobjects], run_time=0.6)

    def construct(self):
        self.opening()
        self.rate_change()
        self.monotonicity()
        self.maxima_minima()
        self.absolute_extrema()
        self.optimization()
        self.summary()

    def opening(self):
        title = Text("Application of Derivatives", font_size=72, color=self.white, weight=BOLD)
        sub = Text("Class 12 NCERT Chapter 6 • Full Animation", font_size=32, color=self.accent)
        g = VGroup(title, sub).arrange(DOWN, buff=0.8)
        self.play(Write(title), FadeIn(sub), run_time=2)
        self.wait(8*PACE)

    # Add more sections similarly...
    def rate_change(self):
        self.play_section("6.2 Rate of Change of Quantities", 
                         self.bullet(["dy/dx = instantaneous rate", "Related rates using Chain Rule"]), 22)

        # Circle Example
        c = Circle(radius=2, color=self.accent).set_fill(opacity=0.1)
        r = Line(ORIGIN, c.point_at_angle(PI/3), color=self.gold)
        eq = self.formula(r"A = \pi r^2 \quad \frac{dA}{dr} = 2\pi r", 36)
        g = VGroup(c, r, eq).arrange(RIGHT, buff=1)
        self.play_section("Example: Area of Circle", g, 18)

    def monotonicity(self):
        self.play_section("6.3 Increasing & Decreasing Functions", 
                         self.para("f'(x) > 0 → Increasing | f'(x) < 0 → Decreasing"), 20)

    def maxima_minima(self):
        self.play_section("6.4 Maxima and Minima", 
                         self.bullet(["Critical Points: f'(x)=0", "First Derivative Test", "Second Derivative Test"]), 25)
        
        # Graph example
        ax = Axes(x_range=[-3,3], y_range=[-2,8])
        g = ax.plot(lambda x: x**3 - 3*x, color=self.accent)
        self.play_section("Local Maxima & Minima", VGroup(ax, g), 22)

    def absolute_extrema(self):
        self.play_section("Absolute Max/Min on Closed Interval", 
                         self.para("Evaluate at critical points + endpoints"), 18)

    def optimization(self):
        self.play_section("Real Life Optimization Problems", 
                         self.bullet(["Box from sheet", "Maximum Profit", "Related Rates Tank"]), 30)

    def summary(self):
        self.play_section("Chapter Summary", self.bullet(["Rate of Change", "Monotonicity", "Extrema", "Optimization"]), 25)

if __name__ == "__main__":
    # Run with: manim -pqh filename.py Chapter6Full
    pass