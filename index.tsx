/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { GoogleGenAI } from "@google/genai";
import React, { useState, useEffect, useCallback } from 'react';
import { createRoot } from 'react-dom/client';

const LOCAL_STORAGE_KEY = 'storyboardAiProject';

const ART_STYLES = ["Cartoon", "Anime", "3D Render", "Photorealistic", "Fantasy Art", "Cyberpunk"];

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

const initialProjectState = {
    title: 'My Storyboard',
    artStyle: 'Cartoon',
    characters: [],
    scenes: [],
};

// --- Helper Components & Icons ---

const IconTrash = () => (
    <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
        <path fillRule="evenodd" d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z" clipRule="evenodd" />
    </svg>
);

const Spinner = () => <div className="spinner"></div>;

const Notification = ({ message, onDismiss }) => {
    if (!message) return null;
    return (
        <div className="fixed bottom-4 right-4 bg-red-500 text-white py-2 px-4 rounded-lg shadow-lg fade-in flex items-center gap-4">
            <p>{message}</p>
            <button onClick={onDismiss} className="text-xl font-bold">&times;</button>
        </div>
    );
};

// --- Main App ---

const App = () => {
    const [project, setProject] = useState(initialProjectState);
    const [newCharacter, setNewCharacter] = useState({ name: '', description: '' });
    const [newScene, setNewScene] = useState('');
    const [isLoading, setIsLoading] = useState(true);
    const [notification, setNotification] = useState('');

    useEffect(() => {
        try {
            const savedProject = localStorage.getItem(LOCAL_STORAGE_KEY);
            if (savedProject) {
                setProject(JSON.parse(savedProject));
            }
        } catch (error) {
            console.error("Failed to load project from localStorage", error);
            setNotification("Could not load your saved project.");
        }
        setIsLoading(false);
    }, []);

    const handleSaveProject = useCallback(() => {
        try {
            // Create a version of the project for saving that excludes image data
            // to avoid exceeding localStorage quota. Images are for session-only viewing.
            const projectToSave = {
                ...project,
                scenes: project.scenes.map(scene => ({
                    ...scene,
                    image: null, // Do not save base64 image data
                    isLoading: false, // Reset loading state on save
                })),
            };
            localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(projectToSave));
        } catch (error) {
            console.error("Failed to save project to localStorage", error);
            if (error instanceof DOMException && error.name === 'QuotaExceededError') {
                setNotification("Storage full. Cannot save project with new images.");
            } else {
                setNotification("Could not save your project.");
            }
        }
    }, [project]);
    
    useEffect(() => {
        // Auto-save whenever project state changes
        if(!isLoading) {
             handleSaveProject();
        }
    }, [project, isLoading, handleSaveProject]);

    const handleResetProject = () => {
        if (window.confirm("Are you sure you want to start a new project? All unsaved changes will be lost.")) {
            setProject(initialProjectState);
            localStorage.removeItem(LOCAL_STORAGE_KEY);
        }
    };

    const updateProject = (key, value) => {
        setProject(prev => ({ ...prev, [key]: value }));
    };

    const handleAddCharacter = (e) => {
        e.preventDefault();
        if (newCharacter.name.trim() && newCharacter.description.trim()) {
            const character = { ...newCharacter, id: crypto.randomUUID() };
            updateProject('characters', [...project.characters, character]);
            setNewCharacter({ name: '', description: '' });
        }
    };

    const handleDeleteCharacter = (id) => {
        updateProject('characters', project.characters.filter(c => c.id !== id));
    };


    const handleAddScene = (e) => {
        e.preventDefault();
        if (newScene.trim()) {
            const scene = { id: crypto.randomUUID(), text: newScene, image: null, isLoading: false };
            updateProject('scenes', [...project.scenes, scene]);
            setNewScene('');
        }
    };

    const handleDeleteScene = (id) => {
        updateProject('scenes', project.scenes.filter(s => s.id !== id));
    };

    const setSceneLoadingState = (id, isLoading) => {
        setProject(prev => ({
            ...prev,
            scenes: prev.scenes.map(s => s.id === id ? { ...s, isLoading } : s)
        }));
    };

    const updateSceneImage = (id, image) => {
         setProject(prev => ({
            ...prev,
            scenes: prev.scenes.map(s => s.id === id ? { ...s, image } : s)
        }));
    }

    const handleGenerateImage = async (sceneId) => {
        const scene = project.scenes.find(s => s.id === sceneId);
        if (!scene) return;

        setSceneLoadingState(sceneId, true);
        setNotification('');

        try {
            const characterDescriptions = project.characters
                .filter(c => scene.text.toLowerCase().includes(c.name.toLowerCase()))
                .map(c => `${c.name}: ${c.description}`)
                .join('. ');

            const fullPrompt = `
                Generate an image in a ${project.artStyle} style.
                Scene: "${scene.text}".
                ${characterDescriptions ? `The following characters are in this scene. Maintain their appearance based on these descriptions: ${characterDescriptions}.` : ''}
                Ensure the characters are consistent with any previous depictions.
            `;
            
            const response = await ai.models.generateImages({
                model: 'imagen-4.0-generate-001',
                prompt: fullPrompt,
                config: { numberOfImages: 1, aspectRatio: '16:9' },
            });

            if (response.generatedImages && response.generatedImages.length > 0) {
                const base64Image = response.generatedImages[0].image.imageBytes;
                const imageUrl = `data:image/png;base64,${base64Image}`;
                updateSceneImage(sceneId, imageUrl);
            } else {
                throw new Error("No image was generated.");
            }

        } catch (error) {
            console.error("Image generation failed:", error);
            setNotification("Failed to generate image. Please try again.");
        } finally {
            setSceneLoadingState(sceneId, false);
        }
    };
    
    if (isLoading) {
        return <div className="flex justify-center items-center h-screen"><Spinner /></div>;
    }

    return (
        <div className="flex h-screen bg-gray-900 text-gray-100">
            {/* Left Panel: Controls */}
            <aside className="w-1/3 h-full bg-gray-800 p-6 overflow-y-auto shadow-2xl">
                <header className="mb-8">
                    <h1 className="text-3xl font-bold text-white">Storyboard AI</h1>
                    <p className="text-gray-400">Define characters, write scenes, create your story.</p>
                </header>

                <section className="space-y-4 mb-8">
                    <button onClick={handleResetProject} className="w-full bg-red-600 hover:bg-red-700 text-white font-bold py-2 px-4 rounded-lg transition duration-200">New Project</button>
                </section>
                
                <section className="space-y-4 mb-8 p-4 bg-gray-900/50 rounded-lg">
                    <h2 className="text-xl font-semibold border-b border-gray-700 pb-2">Project Settings</h2>
                    <div>
                        <label htmlFor="projectTitle" className="block text-sm font-medium text-gray-300 mb-1">Project Title</label>
                        <input type="text" id="projectTitle" value={project.title} onChange={e => updateProject('title', e.target.value)} className="w-full bg-gray-700 border border-gray-600 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500" />
                    </div>
                    <div>
                        <label htmlFor="artStyle" className="block text-sm font-medium text-gray-300 mb-1">Art Style</label>
                        <select id="artStyle" value={project.artStyle} onChange={e => updateProject('artStyle', e.target.value)} className="w-full bg-gray-700 border border-gray-600 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500">
                            {ART_STYLES.map(style => <option key={style} value={style}>{style}</option>)}
                        </select>
                    </div>
                </section>

                <section className="space-y-4 mb-8 p-4 bg-gray-900/50 rounded-lg">
                    <h2 className="text-xl font-semibold border-b border-gray-700 pb-2 mb-4">Characters</h2>
                    <form onSubmit={handleAddCharacter} className="space-y-3">
                        <input type="text" placeholder="Character Name" value={newCharacter.name} onChange={e => setNewCharacter({ ...newCharacter, name: e.target.value })} className="w-full bg-gray-700 border border-gray-600 rounded-md px-3 py-2" required />
                        <textarea placeholder="Character Description (e.g., age, appearance, clothing)" value={newCharacter.description} onChange={e => setNewCharacter({ ...newCharacter, description: e.target.value })} className="w-full bg-gray-700 border border-gray-600 rounded-md px-3 py-2 h-20 resize-none" required></textarea>
                        <button type="submit" className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded-lg transition duration-200">Add Character</button>
                    </form>
                    <ul className="space-y-2 mt-4">
                        {project.characters.map(char => (
                            <li key={char.id} className="fade-in flex justify-between items-start bg-gray-700 p-3 rounded-md">
                                <div>
                                    <p className="font-bold">{char.name}</p>
                                    <p className="text-sm text-gray-400">{char.description}</p>
                                </div>
                                <button onClick={() => handleDeleteCharacter(char.id)} className="text-gray-400 hover:text-red-500 transition duration-200 p-1"><IconTrash /></button>
                            </li>
                        ))}
                    </ul>
                </section>
                
                <section className="p-4 bg-gray-900/50 rounded-lg">
                    <h2 className="text-xl font-semibold border-b border-gray-700 pb-2 mb-4">Scenes</h2>
                     <form onSubmit={handleAddScene} className="space-y-3">
                        <textarea placeholder="Write your next scene..." value={newScene} onChange={e => setNewScene(e.target.value)} className="w-full bg-gray-700 border border-gray-600 rounded-md px-3 py-2 h-24 resize-none" required></textarea>
                        <button type="submit" className="w-full bg-green-600 hover:bg-green-700 text-white font-bold py-2 px-4 rounded-lg transition duration-200">Add Scene</button>
                    </form>
                </section>
            </aside>

            {/* Right Panel: Storyboard */}
            <main className="w-2/3 h-full p-8 overflow-y-auto">
                <h1 className="text-4xl font-bold mb-6">{project.title}</h1>
                <div className="grid grid-cols-1 gap-8">
                    {project.scenes.length === 0 && (
                        <div className="text-center text-gray-500 py-20">
                            <p className="text-lg">Your storyboard is empty.</p>
                            <p>Add characters and scenes to begin your story.</p>
                        </div>
                    )}
                    {project.scenes.map((scene, index) => (
                        <div key={scene.id} className="fade-in bg-gray-800 rounded-xl shadow-lg flex flex-col md:flex-row gap-6 p-6">
                            <div className="flex-1">
                                <h3 className="text-xl font-bold mb-2 text-blue-400">Scene {index + 1}</h3>
                                <p className="text-gray-300 mb-4">{scene.text}</p>
                                <div className="flex gap-2">
                                    <button onClick={() => handleGenerateImage(scene.id)} disabled={scene.isLoading} className="bg-purple-600 hover:bg-purple-700 text-white font-bold py-2 px-4 rounded-lg disabled:bg-gray-500 disabled:cursor-not-allowed transition duration-200">
                                        {scene.isLoading ? 'Generating...' : 'Generate Image'}
                                    </button>
                                     <button onClick={() => handleDeleteScene(scene.id)} className="text-gray-400 hover:text-red-500 transition duration-200 bg-gray-700 hover:bg-gray-600 rounded-lg p-2"><IconTrash /></button>
                                </div>
                            </div>
                            <div className="w-full md:w-64 h-40 bg-gray-700 rounded-lg flex justify-center items-center relative overflow-hidden">
                                {scene.isLoading && <div className="absolute inset-0 bg-black/50 flex justify-center items-center z-10"><Spinner /></div>}
                                {scene.image ? (
                                    <img src={scene.image} alt={`Scene ${index + 1}`} className="w-full h-full object-cover" />
                                ) : (
                                    <span className="text-gray-500 text-sm">No Image</span>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            </main>
            <Notification message={notification} onDismiss={() => setNotification('')} />
        </div>
    );
};

const container = document.getElementById('root');
const root = createRoot(container);
root.render(<App />);