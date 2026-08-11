import * as THREE from "three";
import {OrbitControls} from "three/addons/controls/OrbitControls.js";
import {GUI} from "https://cdn.skypack.dev/lil-gui@0.17.0";
import {COUNTRY_INFO, REGION_NAMES, getCountryColor, isoToFlagEmoji} from "./countries-data.js";

const containerEl = document.querySelector(".globe-wrapper");
const canvasEl = containerEl.querySelector("#globe-3d");
const svgMapDomEl = document.querySelector("#map");
const svgCountries = Array.from(svgMapDomEl.querySelectorAll("path"));
const svgCountryDomEl = document.querySelector("#country");
const countryNameEl = document.querySelector(".info span");

const countryPanelEl = document.querySelector("#countryPanel");
const panelCloseEl = document.querySelector("#panelClose");
const panelFlagEl = document.querySelector("#panelFlag");
const panelRegionEl = document.querySelector("#panelRegion");
const panelNameEl = document.querySelector("#panelName");
const panelCapitalEl = document.querySelector("#panelCapital");
const panelLandmarkEl = document.querySelector("#panelLandmark");
const panelFactEl = document.querySelector("#panelFact");
const animatedPanelEls = countryPanelEl.querySelectorAll(
    ".country-panel__eyebrow, .country-panel__name, .country-panel__stat, .country-panel__fact"
);

let renderer, scene, camera, rayCaster, pointer, controls;
let globeGroup, globeColorMesh, globeStrokesMesh, globeSelectionOuterMesh;

const svgViewBox = [2000, 1000];
const offsetY = -.1;

const params = {
    strokeColor: "#0d0e14",
    defaultColor: "#7d818c",
    hoverColor: "#00C9A2",
    fogColor: "#05050a",
    fogDistance: 2.6,
    strokeWidth: 2,
    hiResScalingFactor: 2,
    lowResScalingFactor: .7
}

const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const accentProxy = {color: "#00c9a2"};

let hoveredCountryIdx = 6;
let selectedCountryIdx = -1;
let isTouchScreen = false;
let isHoverable = true;

const textureLoader = new THREE.TextureLoader();
let staticMapUri;
const bBoxes = [];
const dataUris = [];


initScene();
createControls();

window.addEventListener("resize", updateSize);


containerEl.addEventListener("touchstart", (e) => {
    isTouchScreen = true;
});
containerEl.addEventListener("mousemove", (e) => {
    updateMousePosition(e.clientX, e.clientY);
});
containerEl.addEventListener("click", (e) => {
    updateMousePosition(e.clientX, e.clientY);
    const idx = getCountryIndexAtPointer();
    if (idx !== -1) {
        selectCountry(idx);
    } else if (countryPanelEl.classList.contains("is-open")) {
        closePanel();
    }
});

panelCloseEl.addEventListener("click", closePanel);
window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && countryPanelEl.classList.contains("is-open")) {
        closePanel();
    }
});

function updateMousePosition(eX, eY) {
    pointer.x = (eX - containerEl.offsetLeft) / containerEl.offsetWidth * 2 - 1;
    pointer.y = -((eY - containerEl.offsetTop) / containerEl.offsetHeight) * 2 + 1;
}


function initScene() {
    renderer = new THREE.WebGLRenderer({canvas: canvasEl, alpha: true});
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    scene = new THREE.Scene();
    scene.fog = new THREE.Fog(params.fogColor, 0, params.fogDistance);

    camera = new THREE.OrthographicCamera(-1.2, 1.2, 1.2, -1.2, 0, 3);
    camera.position.z = 1.3;

    globeGroup = new THREE.Group();
    scene.add(globeGroup);

    rayCaster = new THREE.Raycaster();
    rayCaster.far = 1.15;
    pointer = new THREE.Vector2(-1, -1);

    createOrbitControls();
    createGlobe();
    prepareHiResTextures();
    prepareLowResTextures();


    updateSize();

    gsap.ticker.add(render);
}


function createOrbitControls() {
    controls = new OrbitControls(camera, canvasEl);
    controls.enablePan = false;
    // controls.enableZoom = false;
    controls.enableDamping = true;
    controls.minPolarAngle = .46 * Math.PI;
    controls.maxPolarAngle = .46 * Math.PI;
    controls.autoRotate = true;
    controls.autoRotateSpeed *= 1.2;

    controls.addEventListener("start", () => {
        isHoverable = false;
        pointer = new THREE.Vector2(-1, -1);
        gsap.to(globeGroup.scale, {
            duration: .3,
            x: .9,
            y: .9,
            z: .9,
            ease: "power1.inOut"
        })
    });
    controls.addEventListener("end", () => {
        // isHoverable = true;
        gsap.to(globeGroup.scale, {
            duration: .6,
            x: 1,
            y: 1,
            z: 1,
            ease: "back(1.7).out",
            onComplete: () => {
                isHoverable = true;
            }
        })
    });
}

function createGlobe() {
    const globeGeometry = new THREE.IcosahedronGeometry(1, 20);

    const globeColorMaterial = new THREE.MeshBasicMaterial({
        transparent: true,
        alphaTest: true,
        side: THREE.DoubleSide
    });
    const globeStrokeMaterial = new THREE.MeshBasicMaterial({
        transparent: true,
        depthTest: false,
    });
    const outerSelectionColorMaterial = new THREE.MeshBasicMaterial({
        transparent: true,
        side: THREE.DoubleSide
    });

    globeColorMesh = new THREE.Mesh(globeGeometry, globeColorMaterial);
    globeStrokesMesh = new THREE.Mesh(globeGeometry, globeStrokeMaterial);
    globeSelectionOuterMesh = new THREE.Mesh(globeGeometry, outerSelectionColorMaterial);

    globeStrokesMesh.renderOrder = 2;

    globeGroup.add(globeStrokesMesh, globeSelectionOuterMesh, globeColorMesh);
}

function setMapTexture(material, URI) {
    textureLoader.load(
        URI,
        (t) => {
            t.repeat.set(1, 1);
            material.map = t;
            material.needsUpdate = true;
        });
}

function prepareHiResTextures() {
    let svgData;
    gsap.set(svgMapDomEl, {
        attr: {
            "viewBox": "0 " + (offsetY * svgViewBox[1]) + " " + svgViewBox[0] + " " + svgViewBox[1],
            "stroke-width": params.strokeWidth,
            "stroke": params.strokeColor,
            "fill": params.defaultColor,
            "width": svgViewBox[0] * params.hiResScalingFactor,
            "height": svgViewBox[1] * params.hiResScalingFactor,
        }
    })
    svgData = new XMLSerializer().serializeToString(svgMapDomEl);
    staticMapUri = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgData);
    setMapTexture(globeColorMesh.material, staticMapUri);

    gsap.set(svgMapDomEl, {
        attr: {
            "fill": "none",
            "stroke": params.strokeColor,
        }
    })
    svgData = new XMLSerializer().serializeToString(svgMapDomEl);
    staticMapUri = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgData);
    setMapTexture(globeStrokesMesh.material, staticMapUri);
    countryNameEl.innerHTML = svgCountries[hoveredCountryIdx].getAttribute("data-name");

}

function prepareLowResTextures() {
    gsap.set(svgCountryDomEl, {
        attr: {
            "viewBox": "0 " + (offsetY * svgViewBox[1]) + " " + svgViewBox[0] + " " + svgViewBox[1],
            "stroke-width": params.strokeWidth,
            "stroke": params.strokeColor,
            "fill": params.hoverColor,
            "width": svgViewBox[0] * params.lowResScalingFactor,
            "height": svgViewBox[1] * params.lowResScalingFactor,
        }
    })
    svgCountries.forEach((path, idx) => {
        bBoxes[idx] = path.getBBox();
    })
    svgCountries.forEach((path, idx) => {
        svgCountryDomEl.innerHTML = "";
        svgCountryDomEl.appendChild(svgCountries[idx].cloneNode(true));
        const svgData = new XMLSerializer().serializeToString(svgCountryDomEl);
        dataUris[idx] = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgData);
    })
    setMapTexture(globeSelectionOuterMesh.material, dataUris[hoveredCountryIdx]);

}

/** Scan every country's bounding box + fill hit-test to find which one contains this SVG-space UV point. */
function findCountryIndexAtUV(uv) {
    const pointObj = svgMapDomEl.createSVGPoint();
    pointObj.x = uv.x * svgViewBox[0];
    pointObj.y = (1 + offsetY - uv.y) * svgViewBox[1];

    for (let i = 0; i < svgCountries.length; i++) {
        const boundingBox = bBoxes[i];
        if (
            pointObj.x > boundingBox.x &&
            pointObj.x < boundingBox.x + boundingBox.width &&
            pointObj.y > boundingBox.y &&
            pointObj.y < boundingBox.y + boundingBox.height
        ) {
            if (svgCountries[i].isPointInFill(pointObj)) return i;
        }
    }
    return -1;
}

function updateMap(uv = {x: 0, y: 0}) {
    const idx = findCountryIndexAtUV(uv);
    if (idx !== -1 && idx !== hoveredCountryIdx) {
        hoveredCountryIdx = idx;
        setMapTexture(globeSelectionOuterMesh.material, dataUris[hoveredCountryIdx]);
        countryNameEl.innerHTML = svgCountries[hoveredCountryIdx].getAttribute("data-name");
    }
}

/** One-off precise hit-test at the current pointer, used by click (works correctly on touch too). */
function getCountryIndexAtPointer() {
    rayCaster.setFromCamera(pointer, camera);
    const intersects = rayCaster.intersectObject(globeStrokesMesh);
    if (!intersects.length) return -1;
    return findCountryIndexAtUV(intersects[0].uv);
}

function selectCountry(idx) {
    selectedCountryIdx = idx;
    const name = svgCountries[idx].getAttribute("data-name");
    const info = COUNTRY_INFO[name] || null;
    const accent = getCountryColor(name);

    gsap.to(accentProxy, {
        color: accent,
        duration: prefersReducedMotion ? .01 : 1.1,
        ease: "power2.out",
        onUpdate: () => {
            document.documentElement.style.setProperty("--accent", accentProxy.color);
        }
    });

    panelNameEl.textContent = name;
    panelRegionEl.textContent = info ? `// ${REGION_NAMES[info.region]}` : "// uncharted territory";
    panelCapitalEl.textContent = info ? info.capital : "—";
    panelLandmarkEl.textContent = info ? info.landmark : "—";
    panelFactEl.textContent = info
        ? info.fact
        : `${name} is on the map, but the field notes for this one haven't been written yet.`;
    panelFlagEl.textContent = isoToFlagEmoji(info && info.iso);

    openPanel();

    if (!prefersReducedMotion) {
        gsap.fromTo(panelFlagEl,
            {scale: .7, opacity: 0, y: 10},
            {scale: 1, opacity: 1, y: 0, duration: .5, ease: "back.out(1.7)"}
        );
        gsap.fromTo(animatedPanelEls,
            {opacity: 0, y: 10},
            {opacity: 1, y: 0, duration: .45, ease: "power2.out", stagger: .05, delay: .05}
        );
    }
}

function openPanel() {
    countryPanelEl.classList.add("is-open");
    countryPanelEl.setAttribute("aria-hidden", "false");
}

function closePanel() {
    countryPanelEl.classList.remove("is-open");
    countryPanelEl.setAttribute("aria-hidden", "true");
}

function render() {
    controls.update();

    if (isHoverable) {
        rayCaster.setFromCamera(pointer, camera);
        const intersects = rayCaster.intersectObject(globeStrokesMesh);
        if (intersects.length) {
            updateMap(intersects[0].uv);
        }
    }

    if (isTouchScreen && isHoverable) {
        isHoverable = false;
    }

    renderer.render(scene, camera);
}

function updateSize() {
    const side = Math.min(500, Math.min(window.innerWidth, window.innerHeight) - 50);
    containerEl.style.width = side + "px";
    containerEl.style.height = side + "px";
    renderer.setSize(side, side);
}


function createControls() {
    const gui = new GUI();
	
	 gui.close();
	
    gui.addColor(params, "strokeColor")
        .onChange(prepareHiResTextures)
        .name("stroke")
    gui.addColor(params, "defaultColor")
        .onChange(prepareHiResTextures)
        .name("color")
    gui.addColor(params, "hoverColor")
        .onChange(prepareLowResTextures)
        .name("highlight")
    gui.addColor(params, "fogColor")
        .onChange(() => {
            scene.fog = new THREE.Fog(params.fogColor, 0, params.fogDistance);
        })
        .name("fog");
    gui.add(params, "fogDistance", 1, 4)
        .onChange(() => {
            scene.fog = new THREE.Fog(params.fogColor, 0, params.fogDistance);
        })
        .name("fog distance");
}
