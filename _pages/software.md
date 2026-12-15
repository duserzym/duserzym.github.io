---
layout: page
title: Projects
permalink: /software/
description: Scientific software, laboratory tools, and open teaching resources.
nav: true
nav_order: 2
project_categories:
  - U–Pb workflow
  - RapidPy suite
  - Laboratory tools
  - Modeling and analysis
  - Teaching resources
project_category_intros:
  U–Pb workflow: "Linked open-source apps for U–Pb geochronology, from laser-ablation spot dates to ID-TIMS on plucked grains. Results meet in the lab database and in UPb Lab, and a shared reference-material library sits underneath."
  RapidPy suite: "Open-source Python apps from the Institute for Rock Magnetism replace the VB6 software of the RAPID automated superconducting rock magnetometer. RapidPy is the integrated app; each module has its own repository and version and is pinned in RAPID."
project_category_pipelines:
  U–Pb workflow:
    - app: GrainAtlas
      action: image mounts, place spots
    - app: bracketeer
      action: plan the run sequence
    - app: UPbRPy Studio
      action: reduce LA-ICP-MS data
    - app: UPb Lab
      action: review stored results
    - app: GrainAtlas
      action: mark grains to pluck for TIMS
    - app: filament
      action: raw ID-TIMS data to ratios
    - app: ID-TIMS Reduction
      action: ratios to dates
    - app: UPb Lab
      action: review TIMS fractions
  RapidPy suite:
    - app: COM Port Mapper
      action: find the serial ports
    - app: ADwin Tester
      action: check the board and wiring
    - app: AF Tuner
      action: tune the AF coils
    - app: Gaussmeter Control
      action: measure the coil field
    - app: XYZ Control
      action: check the sample changer
    - app: Sample Prep Queue Builder
      action: build the sample queue
    - app: RapidPy
      action: run the measurements
    - app: DataViewer
      action: inspect the results
project_subcategories:
  RapidPy suite:
    - Integrated app and shared code
    - Sample handling and measurement
    - Fields and demagnetization
    - Setup and diagnostics
  Teaching resources:
    - Geochemistry
    - Geophysics
---

<div class="software-directory">
  {% for category in page.project_categories %}
  <section id="{{ category | slugify }}" class="software-category" data-toc-label="{{ category }}" aria-labelledby="{{ category | slugify }}-title">
    <div class="software-category-heading">
      <h2 id="{{ category | slugify }}-title">{{ category }}</h2>
      {% assign category_projects = site.data.software | where: "category", category %}
      <span>{{ category_projects | size }} {% if category_projects.size == 1 %}project{% else %}projects{% endif %}</span>
    </div>
    {% if page.project_category_intros[category] %}
    <p class="software-category-intro">{{ page.project_category_intros[category] }}</p>
    {% endif %}
    {% if page.project_category_pipelines[category] %}
    <ol class="software-pipeline" aria-label="Workflow order">
      {% for step in page.project_category_pipelines[category] %}
      <li><span class="software-pipeline-app">{{ step.app }}</span><span class="software-pipeline-action">{{ step.action }}</span></li>
      {% endfor %}
    </ol>
    {% endif %}
    {% assign subcategories = page.project_subcategories[category] %}
    {% if subcategories %}
      {% for subcategory in subcategories %}
      {% assign subcategory_projects = category_projects | where: "subcategory", subcategory %}
      <section class="software-subcategory" aria-labelledby="{{ category | slugify }}-{{ subcategory | slugify }}-title">
        <h3 id="{{ category | slugify }}-{{ subcategory | slugify }}-title" class="software-subcategory-title">{{ subcategory }}</h3>
        <div class="software-grid">
          {% for project in subcategory_projects %}
            {% include software_card.html heading_level=4 %}
          {% endfor %}
        </div>
      </section>
      {% endfor %}
    {% else %}
    <div class="software-grid">
      {% for project in category_projects %}
        {% include software_card.html %}
      {% endfor %}
    </div>
    {% endif %}
  </section>
  {% endfor %}
  {% include interactive_gallery.html %}
</div>
<script src="{{ '/assets/js/release-links.js' | relative_url }}" defer></script>
