let userHeight = 170;
let camera = null;
let pose = null;
let measurements = {
    height: 170,
    shoulder: 0,
    chest: 0,
    chestCircumference: 0,
    waist: 0,
    waistCircumference: 0,
    hip: 0,
    hipCircumference: 0,
    inseam: 0
};

// Body proportion constants for circular measurements
const BODY_RATIOS = {
    DEPTH_TO_WIDTH: {
        CHEST: 0.75,  // Chest depth is typically about 75% of width
        WAIST: 0.70,  // Waist depth is about 70% of width
        HIP: 0.80     // Hip depth is about 80% of width
    }
};

async function loadMediaPipe() {
    try {
        const statusElement = document.querySelector('.camera-status');
        statusElement.textContent = 'Loading MediaPipe...';
        
        pose = new Pose({
            locateFile: (file) => {
                console.log('Loading MediaPipe file:', file);
                return `https://cdn.jsdelivr.net/npm/@mediapipe/pose/${file}`;
            }
        });

        await pose.initialize();
        console.log('MediaPipe initialized successfully');
        return true;
    } catch (error) {
        console.error('Error loading MediaPipe:', error);
        return false;
    }
}

async function initializeCamera() {
    const videoElement = document.getElementById('webcam');
    const canvasElement = document.getElementById('output');
    const measurementsDiv = document.getElementById('measurements');
    const statusElement = document.querySelector('.camera-status');
    
    try {
        // First load MediaPipe
        statusElement.textContent = 'Loading required components...';
        const mediaLoaded = await loadMediaPipe();
        if (!mediaLoaded) {
            throw new Error('Failed to load MediaPipe');
        }

        // Request camera access
        statusElement.textContent = 'Requesting camera access...';
        const stream = await navigator.mediaDevices.getUserMedia({
            video: {
                width: 640,
                height: 480,
                facingMode: 'user'
            }
        });
        
        videoElement.srcObject = stream;
        statusElement.textContent = 'Camera connected - Stand facing the camera';

        // Set up pose detection with higher accuracy
        pose.setOptions({
            modelComplexity: 2,
            smoothLandmarks: true,
            enableSegmentation: false,
            minDetectionConfidence: 0.7,
            minTrackingConfidence: 0.7
        });

        // Initialize height from input
        measurements.height = parseInt(document.getElementById('heightInput').value) || 170;

        pose.onResults((results) => {
            statusElement.textContent = 'Processing...';
            canvasElement.width = videoElement.videoWidth;
            canvasElement.height = videoElement.videoHeight;
            const ctx = canvasElement.getContext('2d');
            ctx.drawImage(results.image, 0, 0);

            if (results.poseLandmarks) {
                const landmarks = results.poseLandmarks;
                
                if (isPersonVisible(landmarks)) {
                    const ratio = measurements.height / getVirtualHeight(landmarks);
                    
                    // Calculate measurements
                    measurements.shoulder = smoothMeasurement(measurements.shoulder, 
                        distanceBetween(landmarks[11], landmarks[12]) * ratio);
                    
                    measurements.chest = smoothMeasurement(measurements.chest,
                        distanceBetween(landmarks[11], landmarks[12]) * ratio);
                    
                    measurements.waist = smoothMeasurement(measurements.waist,
                        distanceBetween(landmarks[23], landmarks[24]) * ratio);
                    
                    measurements.hip = smoothMeasurement(measurements.hip,
                        distanceBetween(landmarks[23], landmarks[24]) * ratio);
                    
                    measurements.inseam = smoothMeasurement(measurements.inseam,
                        distanceBetween(landmarks[23], landmarks[27]) * ratio);

                    // Calculate circumferences using body ratios
                    measurements.chestCircumference = calculateEllipseCircumference(
                        measurements.chest / 2,
                        (measurements.chest * BODY_RATIOS.DEPTH_TO_WIDTH.CHEST) / 2
                    );

                    measurements.waistCircumference = calculateEllipseCircumference(
                        measurements.waist / 2,
                        (measurements.waist * BODY_RATIOS.DEPTH_TO_WIDTH.WAIST) / 2
                    );

                    measurements.hipCircumference = calculateEllipseCircumference(
                        measurements.hip / 2,
                        (measurements.hip * BODY_RATIOS.DEPTH_TO_WIDTH.HIP) / 2
                    );

                    // Draw measurements on canvas
                    drawBodyLandmarks(ctx, landmarks, canvasElement);
                    drawMeasurementLines(ctx, landmarks, canvasElement, measurements);
                    
                    // Update measurements display
                    updateMeasurementsDisplay(measurementsDiv, measurements);
                    statusElement.textContent = 'Measurements updated';
                } else {
                    statusElement.textContent = 'Please stand further back to be fully visible';
                }
            }
        });

        camera = new Camera(videoElement, {
            onFrame: async () => { 
                try {
                    await pose.send({ image: videoElement });
                } catch (error) {
                    console.error('Error processing frame:', error);
                    statusElement.textContent = 'Error processing frame';
                }
            },
            width: 640,
            height: 480
        });
        
        await camera.start();
        console.log('Camera started successfully');
    } catch (error) {
        console.error('Error initializing camera:', error);
        statusElement.textContent = 'Camera error';
        measurementsDiv.innerHTML = `
            <div class="measurement-item error">
                <h3>Camera Error</h3>
                <p>Unable to access camera. Please make sure:</p>
                <ul>
                    <li>Your camera is connected and working</li>
                    <li>You have granted camera permissions to this website</li>
                    <li>No other application is using your camera</li>
                </ul>
                <button onclick="initializeCamera()">Retry Camera</button>
            </div>
        `;
    }
}

function drawBodyLandmarks(ctx, landmarks, canvas) {
    // Draw dots for each landmark
    ctx.fillStyle = '#ff0000';
    landmarks.forEach(landmark => {
        ctx.beginPath();
        ctx.arc(landmark.x * canvas.width, landmark.y * canvas.height, 3, 0, 2 * Math.PI);
        ctx.fill();
    });
}

function drawMeasurementLines(ctx, landmarks, canvas, measurements) {
    ctx.strokeStyle = '#00ff00';
    ctx.lineWidth = 2;
    
    // Draw shoulder width
    drawMeasurementLine(ctx, landmarks[11], landmarks[12], canvas, `Shoulder: ${measurements.shoulder.toFixed(1)}cm`);
    
    // Draw chest width
    const chestY = (landmarks[11].y + landmarks[23].y) * 0.3 + landmarks[11].y * 0.7;
    drawMeasurementLine(
        ctx,
        {x: landmarks[11].x, y: chestY},
        {x: landmarks[12].x, y: chestY},
        canvas,
        `Chest: ${measurements.chest.toFixed(1)}cm`
    );
    
    // Draw waist width
    drawMeasurementLine(ctx, landmarks[23], landmarks[24], canvas, `Waist: ${measurements.waist.toFixed(1)}cm`);
    
    // Draw hip width
    const hipY = (landmarks[23].y + landmarks[25].y) * 0.5;
    drawMeasurementLine(
        ctx,
        {x: landmarks[23].x, y: hipY},
        {x: landmarks[24].x, y: hipY},
        canvas,
        `Hip: ${measurements.hip.toFixed(1)}cm`
    );
    
    // Draw inseam
    drawMeasurementLine(ctx, landmarks[23], landmarks[27], canvas, `Inseam: ${measurements.inseam.toFixed(1)}cm`);
}

function updateMeasurementsDisplay(measurementsDiv, measurements) {
    measurementsDiv.innerHTML = `
        <div class="measurement-item">
            <h3>Body Measurements</h3>
            <p>Height: ${measurements.height} cm</p>
            <p>Shoulder Width: ${measurements.shoulder.toFixed(1)} cm</p>
            <p>Chest Width: ${measurements.chest.toFixed(1)} cm</p>
            <p>Chest Circumference: ${measurements.chestCircumference.toFixed(1)} cm</p>
            <p>Waist Width: ${measurements.waist.toFixed(1)} cm</p>
            <p>Waist Circumference: ${measurements.waistCircumference.toFixed(1)} cm</p>
            <p>Hip Width: ${measurements.hip.toFixed(1)} cm</p>
            <p>Hip Circumference: ${measurements.hipCircumference.toFixed(1)} cm</p>
            <p>Inseam Length: ${measurements.inseam.toFixed(1)} cm</p>
        </div>
    `;
}

function calculateEllipseCircumference(a, b) {
    // Ramanujan's approximation for ellipse perimeter
    const h = Math.pow((a - b) / (a + b), 2);
    return Math.PI * (a + b) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)));
}

function drawMeasurementLine(ctx, start, end, canvas, label, yOffset = 0) {
    if (start.visibility < 0.7 || end.visibility < 0.7) return;

    ctx.beginPath();
    const x1 = start.x * canvas.width;
    const y1 = start.y * canvas.height;
    const x2 = end.x * canvas.width;
    const y2 = end.y * canvas.height;
    
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    
    // Draw label with offset
    const centerX = (x1 + x2) / 2;
    const centerY = (y1 + y2) / 2 + yOffset;
    ctx.fillStyle = '#00ff00';
    ctx.font = '14px Arial';
    ctx.fillText(label, centerX, centerY - 5);
}

function updateHeight() {
    const newHeight = parseInt(document.getElementById('heightInput').value);
    if (newHeight && newHeight > 0) {
        measurements.height = newHeight;
        console.log('Height updated to:', newHeight);
    } else {
        alert('Please enter a valid height in centimeters');
    }
}

function getVirtualHeight(landmarks) {
    // Use the distance from top of head to ankle for height
    return distanceBetween(landmarks[0], landmarks[28]);
}

function distanceBetween(a, b) {
    return Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);
}

function smoothMeasurement(oldValue, newValue) {
    const smoothingFactor = 0.3; // Lower = more smoothing
    return oldValue ? oldValue * (1 - smoothingFactor) + newValue * smoothingFactor : newValue;
}

function isPersonVisible(landmarks) {
    // Check if key landmarks are visible
    const keyPoints = [0, 11, 12, 23, 24, 27, 28];
    return keyPoints.every(point => landmarks[point].visibility > 0.7);
}

// Initialize camera when the page loads
document.addEventListener('DOMContentLoaded', () => {
    initializeCamera();
});